//! Fetching from an address a stranger chose.
//!
//! The URLs come from the sender's DNS and certificate, so they must not be able
//! to reach anything a member of the public could not.

use anyhow::{Result, anyhow, bail};
use mail_auth::hickory_resolver::TokioResolver;
use reqwest::Url;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::time::Duration;

const TIMEOUT: Duration = Duration::from_secs(10);

pub fn is_public(address: IpAddr) -> bool {
    match address {
        IpAddr::V4(address) => is_public_v4(address),
        IpAddr::V6(address) => is_public_v6(address),
    }
}

fn is_public_v4(address: Ipv4Addr) -> bool {
    let [a, b, c, _] = address.octets();
    !(address.is_private()
        || address.is_loopback()
        || address.is_link_local()
        || address.is_broadcast()
        || address.is_documentation()
        || a == 0
        || a >= 224
        // Carrier-grade NAT, protocol assignments, benchmarking.
        || (a == 100 && (64..128).contains(&b))
        || (a == 192 && b == 0 && c == 0)
        || (a == 198 && (18..20).contains(&b)))
}

/// Only global unicast, and none of the ranges inside it that tunnel to IPv4.
fn is_public_v6(address: Ipv6Addr) -> bool {
    let [first, second, ..] = address.segments();
    (first & 0xe000) == 0x2000
        && first != 0x2002
        && !(first == 0x2001 && (second == 0 || second == 0x0db8))
}

/// Accepts a plain URL with a host name on the scheme's usual port.
pub fn check_url(address: &str, schemes: &[&str]) -> Result<Url> {
    let url = Url::parse(address)?;
    if !schemes.contains(&url.scheme())
        || url.domain().is_none()
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        bail!("address not allowed");
    }
    Ok(url)
}

/// Downloads at most `limit` bytes. Redirects are refused, and the connection
/// goes to the addresses checked here, so DNS cannot answer differently later.
pub async fn download(
    resolver: &TokioResolver,
    address: &str,
    schemes: &[&str],
    limit: usize,
) -> Result<Vec<u8>> {
    let url = check_url(address, schemes)?;
    let host = url.domain().ok_or_else(|| anyhow!("no host"))?.to_string();
    let port = url.port_or_known_default().unwrap_or(443);
    let found: Vec<IpAddr> = resolver
        .lookup_ip(format!("{}.", host.trim_end_matches('.')))
        .await?
        .iter()
        .collect();
    if found.is_empty() || !found.iter().all(|address| is_public(*address)) {
        bail!("the host does not resolve to public addresses only");
    }
    let addresses: Vec<SocketAddr> = found
        .into_iter()
        .map(|address| SocketAddr::new(address, port))
        .collect();

    let roots = rustls::RootCertStore {
        roots: webpki_roots::TLS_SERVER_ROOTS.to_vec(),
    };
    let tls = rustls::ClientConfig::builder_with_provider(
        rustls::crypto::ring::default_provider().into(),
    )
    .with_safe_default_protocol_versions()?
    .with_root_certificates(roots)
    .with_no_client_auth();
    let client = reqwest::Client::builder()
        .tls_backend_preconfigured(tls)
        .redirect(reqwest::redirect::Policy::none())
        .no_proxy()
        .resolve_to_addrs(&host, &addresses)
        .timeout(TIMEOUT)
        .build()?;

    let mut response = client.get(url).send().await?;
    if !response.status().is_success() {
        bail!("server answered {}", response.status());
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        if body.len() + chunk.len() > limit {
            bail!("file is too large");
        }
        body.extend_from_slice(&chunk);
    }
    Ok(body)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn refuses_inside_addresses() {
        for address in [
            "127.0.0.1",
            "10.0.0.5",
            "172.16.0.1",
            "192.168.1.1",
            "169.254.169.254",
            "100.64.0.1",
            "0.0.0.0",
            "::1",
            "fe80::1",
            "fd00::1",
            "::ffff:127.0.0.1",
            "64:ff9b::a00:1",
            "2002:7f00:1::",
        ] {
            assert!(!is_public(address.parse().unwrap()), "{address}");
        }
        for address in ["1.1.1.1", "93.184.216.34", "2606:4700::1111"] {
            assert!(is_public(address.parse().unwrap()), "{address}");
        }
    }

    #[test]
    fn refuses_unusual_urls() {
        assert!(check_url("https://brand.test/vmc.pem", &["https"]).is_ok());
        for address in [
            "http://brand.test/vmc.pem",
            "file:///etc/passwd",
            "https://127.0.0.1/vmc.pem",
            "https://[::1]/vmc.pem",
            "https://brand.test:8443/vmc.pem",
            "https://user:secret@brand.test/vmc.pem",
        ] {
            assert!(check_url(address, &["https"]).is_err(), "{address}");
        }
    }
}
