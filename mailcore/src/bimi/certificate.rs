//! Verification of the mark certificate a BIMI record points at.

use anyhow::{Result, anyhow, bail};
use rustls::pki_types::pem::PemObject;
use rustls::pki_types::{CertificateDer, ServerName, TrustAnchor, UnixTime};
use webpki::{
    BorrowedCertRevocationList, CertRevocationList, EndEntityCert, ExpirationPolicy, KeyUsage,
    RevocationCheckDepth, RevocationOptionsBuilder,
};
use x509_parser::extensions::{DistributionPointName, GeneralName, ParsedExtension};

/// id-kp-BrandIndicatorforMessageIdentification, 1.3.6.1.5.5.7.3.31. A web
/// server certificate does not carry it, so none can stand in for a mark one.
const BIMI_USAGE: &[u8] = &[0x2b, 0x06, 0x01, 0x05, 0x05, 0x07, 0x03, 0x1f];
const MARK_TYPE: &str = "1.3.6.1.4.1.53087.1.13";
const TRADEMARK_NUMBER: &str = "1.3.6.1.4.1.53087.1.4";

/// The roots that issue mark certificates, from the issuers BIMI lists. They are
/// not in any browser trust store, so they are pinned here.
const ROOTS: [&str; 4] = [
    include_str!("roots/digicert.pem"),
    include_str!("roots/globalsign.pem"),
    include_str!("roots/sslcom-rsa.pem"),
    include_str!("roots/sslcom-ecc.pem"),
];

pub fn pinned_roots() -> Result<Vec<TrustAnchor<'static>>> {
    ROOTS
        .iter()
        .map(|pem| {
            let der = CertificateDer::from_pem_slice(pem.as_bytes())?;
            Ok(webpki::anchor_from_trusted_cert(&der)?.to_owned())
        })
        .collect()
}

/// The certificates of a PEM file: the mark certificate, then its issuers.
pub fn parse_chain(pem: &[u8]) -> Result<Vec<CertificateDer<'static>>> {
    let chain = CertificateDer::pem_slice_iter(pem).collect::<Result<Vec<_>, _>>()?;
    if chain.is_empty() || chain.len() > 6 {
        bail!("a mark certificate file holds between one and six certificates");
    }
    Ok(chain)
}

/// Where the issuer publishes the revocation list for the mark certificate.
pub fn crl_address(leaf: &CertificateDer<'_>) -> Result<String> {
    let (_, certificate) = x509_parser::parse_x509_certificate(leaf)?;
    certificate
        .extensions()
        .iter()
        .filter_map(|extension| match extension.parsed_extension() {
            ParsedExtension::CRLDistributionPoints(points) => Some(&points.points),
            _ => None,
        })
        .flatten()
        .filter_map(|point| match &point.distribution_point {
            Some(DistributionPointName::FullName(names)) => Some(names),
            _ => None,
        })
        .flatten()
        .find_map(|name| match name {
            GeneralName::URI(address) => Some(address.to_string()),
            _ => None,
        })
        .ok_or_else(|| anyhow!("the certificate names no revocation list"))
}

/// Gmail's checkmark is for registered and government marks; a Common Mark
/// Certificate chains to the same roots but proves no trademark.
fn registered_mark(leaf: &CertificateDer<'_>) -> Result<bool> {
    let (_, certificate) = x509_parser::parse_x509_certificate(leaf)?;
    let attribute = |oid: &str| {
        certificate
            .subject()
            .iter_attributes()
            .find(|item| item.attr_type().to_id_string() == oid)
            .and_then(|item| item.as_str().ok())
    };
    Ok(match attribute(MARK_TYPE) {
        Some(kind) => matches!(kind, "Registered Mark" | "Government Mark"),
        // Issued before the type was recorded, when only trademarks qualified.
        None => attribute(TRADEMARK_NUMBER).is_some(),
    })
}

/// Succeeds when the chain is a current, unrevoked registered-mark certificate
/// from one of `roots` that names one of `names`.
pub fn verify(
    chain: &[CertificateDer<'_>],
    names: &[String],
    roots: &[TrustAnchor<'_>],
    revocation_list: &[u8],
    now: UnixTime,
) -> Result<()> {
    let (leaf, issuers) = chain.split_first().ok_or_else(|| anyhow!("empty chain"))?;
    let end_entity = EndEntityCert::try_from(leaf)?;
    let list: CertRevocationList<'_> =
        BorrowedCertRevocationList::from_der(revocation_list)?.into();
    let lists = [&list];
    let revocation = RevocationOptionsBuilder::new(&lists)
        .map_err(|_| anyhow!("no revocation list"))?
        .with_depth(RevocationCheckDepth::EndEntity)
        .with_expiration_policy(ExpirationPolicy::Enforce)
        .build();
    end_entity.verify_for_usage(
        webpki::ALL_VERIFICATION_ALGS,
        roots,
        issuers,
        now,
        KeyUsage::required(BIMI_USAGE),
        Some(revocation),
        None,
    )?;
    let named = names.iter().any(|name| {
        ServerName::try_from(name.as_str())
            .is_ok_and(|name| end_entity.verify_is_valid_for_subject_name(&name).is_ok())
    });
    if !named {
        bail!("the certificate is for another domain");
    }
    if !registered_mark(leaf)? {
        bail!("not a registered-mark certificate");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use rcgen::{
        BasicConstraints, CertificateParams, CertificateRevocationListParams, CrlDistributionPoint,
        DnType, ExtendedKeyUsagePurpose, IsCa, Issuer, KeyIdMethod, KeyPair, KeyUsagePurpose,
        RevokedCertParams, SerialNumber, date_time_ymd,
    };

    const BIMI_EKU: [u64; 9] = [1, 3, 6, 1, 5, 5, 7, 3, 31];
    const MARK_TYPE_ARCS: [u64; 9] = [1, 3, 6, 1, 4, 1, 53087, 1, 13];

    struct Case {
        usage: ExtendedKeyUsagePurpose,
        mark: &'static str,
        revoked: bool,
        list_until: i32,
    }

    impl Default for Case {
        fn default() -> Self {
            Self {
                usage: ExtendedKeyUsagePurpose::Other(BIMI_EKU.to_vec()),
                mark: "Registered Mark",
                revoked: false,
                list_until: 2099,
            }
        }
    }

    /// A root, a certificate it issued for brand.test, and its revocation list.
    fn issue(case: Case) -> (CertificateDer<'static>, CertificateDer<'static>, Vec<u8>) {
        let root_key = KeyPair::generate().unwrap();
        let mut root = CertificateParams::new(Vec::new()).unwrap();
        root.is_ca = IsCa::Ca(BasicConstraints::Unconstrained);
        root.distinguished_name
            .push(DnType::CommonName, "Test Mark Root");
        root.key_usages = vec![KeyUsagePurpose::KeyCertSign, KeyUsagePurpose::CrlSign];
        let root_certificate = root.self_signed(&root_key).unwrap();
        let issuer = Issuer::new(root, root_key);

        let serial = SerialNumber::from(42u64);
        let mut leaf = CertificateParams::new(vec!["brand.test".to_string()]).unwrap();
        leaf.serial_number = Some(serial.clone());
        leaf.distinguished_name
            .push(DnType::CustomDnType(MARK_TYPE_ARCS.to_vec()), case.mark);
        leaf.extended_key_usages = vec![case.usage];
        leaf.crl_distribution_points = vec![CrlDistributionPoint {
            uris: vec!["http://crl.issuer.test/marks.crl".to_string()],
        }];
        let leaf_certificate = leaf
            .signed_by(&KeyPair::generate().unwrap(), &issuer)
            .unwrap();

        let list = CertificateRevocationListParams {
            this_update: date_time_ymd(2020, 1, 1),
            next_update: date_time_ymd(case.list_until, 1, 1),
            crl_number: SerialNumber::from(1u64),
            issuing_distribution_point: None,
            revoked_certs: case
                .revoked
                .then(|| RevokedCertParams {
                    serial_number: serial,
                    revocation_time: date_time_ymd(2021, 1, 1),
                    reason_code: None,
                    invalidity_date: None,
                })
                .into_iter()
                .collect(),
            key_identifier_method: KeyIdMethod::Sha256,
        }
        .signed_by(&issuer)
        .unwrap();

        (
            leaf_certificate.der().clone(),
            root_certificate.der().clone(),
            list.der().to_vec(),
        )
    }

    fn check(case: Case, domain: &str) -> Result<()> {
        let (leaf, root, list) = issue(case);
        let roots = [webpki::anchor_from_trusted_cert(&root).unwrap().to_owned()];
        verify(
            &[leaf],
            &[domain.to_string()],
            &roots,
            &list,
            UnixTime::now(),
        )
    }

    #[test]
    fn accepts_a_registered_mark_for_the_domain() {
        check(Case::default(), "brand.test").unwrap();
    }

    #[test]
    fn rejects_everything_else() {
        assert!(check(Case::default(), "other.test").is_err());
        let server = Case {
            usage: ExtendedKeyUsagePurpose::ServerAuth,
            ..Case::default()
        };
        assert!(check(server, "brand.test").is_err());
        let common = Case {
            mark: "Prior Use Mark",
            ..Case::default()
        };
        assert!(check(common, "brand.test").is_err());
        let revoked = Case {
            revoked: true,
            ..Case::default()
        };
        assert!(check(revoked, "brand.test").is_err());
        let stale = Case {
            list_until: 2021,
            ..Case::default()
        };
        assert!(check(stale, "brand.test").is_err());
    }

    #[test]
    fn rejects_an_unpinned_root() {
        let (leaf, _, list) = issue(Case::default());
        let names = ["brand.test".to_string()];
        let roots = pinned_roots().unwrap();
        assert_eq!(roots.len(), 4);
        assert!(verify(&[leaf], &names, &roots, &list, UnixTime::now()).is_err());
    }

    #[test]
    fn reads_the_revocation_address() {
        let (leaf, _, _) = issue(Case::default());
        assert_eq!(
            crl_address(&leaf).unwrap(),
            "http://crl.issuer.test/marks.crl"
        );
    }
}
