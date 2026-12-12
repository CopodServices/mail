//! The verified-sender checkmark, by the BIMI rules Gmail applies to its own.
//!
//! A domain qualifies when it rejects or quarantines all mail that fails DMARC
//! and holds a registered-mark certificate. The message itself must also pass
//! DMARC, which the caller checks. Any doubt means no checkmark.

mod certificate;
mod fetch;
mod records;

use anyhow::{Result, anyhow, bail};
use mail_auth::hickory_resolver::TokioResolver;
use mail_auth::hickory_resolver::proto::rr::RData;
use mail_parser::HeaderName;
use rustls::pki_types::{TrustAnchor, UnixTime};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::Semaphore;
use tracing::debug;

const MAX_CERTIFICATE_FILE: usize = 64 * 1024;
const MAX_REVOCATION_LIST: usize = 4 * 1024 * 1024;
/// Bounds how long a revocation goes unnoticed.
const VERIFIED_FOR: Duration = Duration::from_secs(6 * 60 * 60);
const UNVERIFIED_FOR: Duration = Duration::from_secs(60 * 60);
const CACHE_LIMIT: usize = 10_000;

/// The domain a checkmark would vouch for: that of the only From address. A
/// second From header or address could show one sender and authenticate another.
pub fn sender_domain(message: &mail_parser::Message<'_>) -> Option<String> {
    let headers = message
        .headers()
        .iter()
        .filter(|header| header.name == HeaderName::From)
        .count();
    let [address] = message.from()?.as_list()? else {
        return None;
    };
    let (_, domain) = address.address()?.rsplit_once('@')?;
    (headers == 1).then(|| domain.to_ascii_lowercase())
}

pub struct Verifier {
    resolver: Arc<TokioResolver>,
    roots: Vec<TrustAnchor<'static>>,
    cache: Mutex<HashMap<String, (bool, Instant)>>,
    slots: Semaphore,
}

impl Verifier {
    pub fn new(resolver: Arc<TokioResolver>) -> Result<Self> {
        Ok(Self {
            resolver,
            roots: certificate::pinned_roots()?,
            cache: Mutex::default(),
            slots: Semaphore::new(8),
        })
    }

    pub async fn is_verified(&self, domain: &str) -> bool {
        let domain = domain.trim_end_matches('.').to_ascii_lowercase();
        let cached = self.cache.lock().ok().and_then(|cache| {
            let (verified, until) = cache.get(&domain)?;
            (*until > Instant::now()).then_some(*verified)
        });
        if let Some(verified) = cached {
            return verified;
        }
        let Ok(_slot) = self.slots.acquire().await else {
            return false;
        };
        let verified = match self.check(&domain).await {
            Ok(()) => true,
            Err(error) => {
                debug!(%domain, %error, "sender is not verified");
                false
            }
        };
        if let Ok(mut cache) = self.cache.lock() {
            if cache.len() >= CACHE_LIMIT {
                cache.clear();
            }
            let lifetime = if verified {
                VERIFIED_FOR
            } else {
                UNVERIFIED_FOR
            };
            cache.insert(domain, (verified, Instant::now() + lifetime));
        }
        verified
    }

    async fn check(&self, domain: &str) -> Result<()> {
        let mut published = false;
        for candidate in ancestors(domain) {
            let records = self.txt(&format!("_dmarc.{candidate}")).await?;
            let mut dmarc = records.iter().filter(|record| records::is_dmarc(record));
            let Some(record) = dmarc.next() else {
                continue;
            };
            // Every level that states a policy has to enforce it.
            if dmarc.next().is_some()
                || !records::dmarc_enforced(record, candidate != domain && !published)
            {
                bail!("DMARC is not enforced at {candidate}");
            }
            published = true;
        }
        if !published {
            bail!("no DMARC policy");
        }

        for candidate in ancestors(domain) {
            let selector = format!("default._bimi.{candidate}");
            let records = self.txt(&selector).await?;
            let Some(authority) = records
                .iter()
                .find_map(|record| records::bimi_authority(record))
            else {
                continue;
            };
            let address = authority.ok_or_else(|| anyhow!("BIMI names no certificate"))?;
            let pem =
                fetch::download(&self.resolver, address, &["https"], MAX_CERTIFICATE_FILE).await?;
            let chain = certificate::parse_chain(&pem)?;
            // Revocation lists are signed, so plain HTTP is safe and usual.
            let list = fetch::download(
                &self.resolver,
                &certificate::crl_address(&chain[0])?,
                &["http", "https"],
                MAX_REVOCATION_LIST,
            )
            .await?;
            let names = [domain.to_string(), candidate.to_string(), selector.clone()];
            return certificate::verify(&chain, &names, &self.roots, &list, UnixTime::now());
        }
        bail!("no BIMI record")
    }

    /// The TXT records at a name; a name without any is an empty list, and a
    /// failed lookup is an error.
    async fn txt(&self, name: &str) -> Result<Vec<String>> {
        let lookup = match self.resolver.txt_lookup(format!("{name}.")).await {
            Ok(lookup) => lookup,
            Err(error) if error.is_no_records_found() => return Ok(Vec::new()),
            Err(error) => return Err(error.into()),
        };
        Ok(lookup
            .answers()
            .iter()
            .filter_map(|record| match &record.data {
                RData::TXT(txt) => Some(String::from_utf8_lossy(&txt.txt_data.concat()).into()),
                _ => None,
            })
            .collect())
    }
}

/// The domain and its parents, stopping before the top-level domain.
fn ancestors(domain: &str) -> impl Iterator<Item = &str> {
    std::iter::successors(Some(domain), |name| {
        name.split_once('.').map(|(_, parent)| parent)
    })
    .filter(|name| name.contains('.'))
    .take(5)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn domain(raw: &str) -> Option<String> {
        sender_domain(&crate::meta::parse(raw.as_bytes())?)
    }

    #[test]
    fn vouches_for_one_from_address_only() {
        assert_eq!(
            domain("From: Brand <a@Brand.test>\r\n\r\nhi").as_deref(),
            Some("brand.test")
        );
        assert_eq!(domain("From: a@brand.test, b@evil.test\r\n\r\nhi"), None);
        assert_eq!(
            domain("From: a@brand.test\r\nFrom: b@evil.test\r\n\r\nhi"),
            None
        );
    }

    #[test]
    fn walks_up_to_the_last_name_with_a_dot() {
        let names: Vec<_> = ancestors("mail.brand.test").collect();
        assert_eq!(names, ["mail.brand.test", "brand.test"]);
    }
}
