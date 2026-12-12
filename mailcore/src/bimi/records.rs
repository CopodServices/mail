//! The two DNS records a verified sender publishes.

/// The `tag=value` pairs of a record that starts with `v=<version>`.
fn tags<'a>(record: &'a str, version: &str) -> Option<Vec<(String, &'a str)>> {
    let tags: Vec<(String, &str)> = record
        .split(';')
        .filter_map(|part| part.split_once('='))
        .map(|(name, value)| (name.trim().to_ascii_lowercase(), value.trim()))
        .collect();
    let (name, value) = tags.first()?;
    (name == "v" && value.eq_ignore_ascii_case(version)).then_some(tags)
}

fn tag<'a>(tags: &[(String, &'a str)], name: &str) -> Option<&'a str> {
    tags.iter()
        .find(|(candidate, _)| candidate == name)
        .map(|(_, value)| *value)
}

pub fn is_dmarc(record: &str) -> bool {
    tags(record, "DMARC1").is_some()
}

/// Whether a DMARC record rejects or quarantines all failing mail. BIMI asks
/// for that of the domain and, through `sp`, of its subdomains.
pub fn dmarc_enforced(record: &str, inherited: bool) -> bool {
    let Some(tags) = tags(record, "DMARC1") else {
        return false;
    };
    let strict = |value: &str| {
        value.eq_ignore_ascii_case("quarantine") || value.eq_ignore_ascii_case("reject")
    };
    let policy = tag(&tags, "p").is_some_and(strict);
    let subdomains = tag(&tags, "sp").map(strict);
    let complete = tag(&tags, "pct").is_none_or(|pct| pct == "100");
    complete
        && policy
        && subdomains.unwrap_or(true)
        // A subdomain relying on its parent is covered only by these two tags.
        && (!inherited || subdomains.unwrap_or(policy))
}

/// The mark certificate address of a BIMI record: `None` when the record is not
/// one, `Some(None)` when the domain publishes BIMI without a certificate.
pub fn bimi_authority(record: &str) -> Option<Option<&str>> {
    let tags = tags(record, "BIMI1")?;
    Some(tag(&tags, "a").filter(|value| !value.is_empty()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_full_enforcement_counts() {
        assert!(dmarc_enforced("v=DMARC1; p=reject", false));
        assert!(dmarc_enforced("v=DMARC1; p=quarantine; pct=100", false));
        assert!(!dmarc_enforced("v=DMARC1; p=none", false));
        assert!(!dmarc_enforced("v=DMARC1; p=reject; pct=50", false));
        assert!(!dmarc_enforced("v=DMARC1; p=reject; sp=none", false));
        assert!(!dmarc_enforced("v=DMARC1; p=reject; sp=none", true));
        assert!(dmarc_enforced("v=DMARC1; p=reject; sp=reject", true));
        assert!(!dmarc_enforced("p=reject; v=DMARC1", false));
    }

    #[test]
    fn reads_the_certificate_address() {
        let record = "v=BIMI1; l=https://a.test/logo.svg; a=https://a.test/vmc.pem";
        assert_eq!(bimi_authority(record), Some(Some("https://a.test/vmc.pem")));
        assert_eq!(
            bimi_authority("v=BIMI1; l=https://a.test/l.svg; a="),
            Some(None)
        );
        assert_eq!(bimi_authority("v=spf1 -all"), None);
    }
}
