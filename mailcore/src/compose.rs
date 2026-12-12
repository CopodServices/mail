use anyhow::{Context, Result};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use mail_builder::headers::address::Address;
use mail_builder::headers::content_type::ContentType;
use mail_builder::mime::MimePart;

/// The header values the composer was given, as RFC5322 addresses.
///
/// A value is a bare address or carries a display name (`"Info" <info@x>`);
/// mail-builder would take the whole string as one address and wrap it in
/// another pair of angle brackets, so the name and the address come out first.
fn to_addresses(values: &[String]) -> Vec<Address<'_>> {
    values
        .iter()
        .map(|value| {
            let (name, email) = crate::address::split_display_name(value);
            Address::new_address(name, email)
        })
        .collect()
}

/// One header value as an RFC5322 address, display name kept.
fn single_address(value: &str) -> Address<'_> {
    let (name, email) = crate::address::split_display_name(value);
    Address::new_address(name, email)
}

/// Builds a simple message (optional text and HTML parts) with mail-builder.
pub fn simple(
    from: &str,
    to: &[String],
    subject: &str,
    text: Option<&str>,
    html: Option<&str>,
) -> Result<Vec<u8>> {
    let mut builder = mail_builder::MessageBuilder::new()
        .from(single_address(from))
        .to(to_addresses(to))
        .subject(subject);

    if let Some(text) = text {
        builder = builder.text_body(text);
    }
    if let Some(html) = html {
        builder = builder.html_body(html);
    }

    builder
        .write_to_vec()
        .context("failed to build the message")
}

/// A binary attachment to include in a composed message.
pub struct Attachment<'a> {
    pub filename: &'a str,
    pub content_type: &'a str,
    pub bytes: &'a [u8],
    /// The name a body's cid: reference uses for this part.
    pub content_id: Option<&'a str>,
    /// Drawn inside the body rather than listed as a file.
    pub inline: bool,
}

/// Everything the composer needs to build a message or a stored draft.
pub struct Compose<'a> {
    pub from: &'a str,
    pub to: &'a [String],
    pub cc: &'a [String],
    pub bcc: &'a [String],
    pub subject: &'a str,
    pub text: Option<&'a str>,
    pub html: Option<&'a str>,
    pub attachments: &'a [Attachment<'a>],
    pub message_id: Option<&'a str>,
    pub in_reply_to: Option<&'a str>,
    pub references: Option<&'a str>,
}

/// A Message-ID for a message this service composes.
///
/// mail-builder would build one from the local hostname, which in a container is
/// the pod name: it is not a domain, it says where the mail was composed, and it
/// changes with every rollout. The configured hostname is what belongs there.
///
/// The value is bare, the way mail-builder and the parser both want it: the
/// builder wraps the header in the angle brackets itself.
pub fn message_id(hostname: &str) -> String {
    format!("{}@{}", uuid::Uuid::now_v7(), hostname)
}

/// Builds a message with recipients, threading headers and attachments.
pub fn build(message: &Compose<'_>) -> Result<Vec<u8>> {
    let mut builder = mail_builder::MessageBuilder::new()
        .from(single_address(message.from))
        .to(to_addresses(message.to))
        .subject(message.subject);

    let cc = to_addresses(message.cc);
    if !cc.is_empty() {
        builder = builder.cc(cc);
    }
    let bcc = to_addresses(message.bcc);
    if !bcc.is_empty() {
        builder = builder.bcc(bcc);
    }
    if let Some(message_id) = message.message_id {
        builder = builder.message_id(message_id);
    }
    if let Some(in_reply_to) = message.in_reply_to {
        builder = builder.in_reply_to(in_reply_to);
    }
    if let Some(references) = message.references {
        builder = builder.references(references);
    }
    if message.attachments.iter().any(|a| a.content_id.is_some()) {
        builder = builder.body(body_with_parts(message));
    } else {
        if let Some(text) = message.text {
            builder = builder.text_body(text);
        }
        if let Some(html) = message.html {
            builder = builder.html_body(html);
        }
        for attachment in message.attachments {
            builder = builder.attachment(
                attachment.content_type,
                attachment.filename,
                attachment.bytes.to_vec(),
            );
        }
    }

    builder
        .write_to_vec()
        .context("failed to build the message")
}

/// One binary part. A file is offered for download; an inline part is drawn by
/// the body, and keeps its name on the content type.
fn binary_part<'a>(attachment: &Attachment<'a>) -> MimePart<'a> {
    let bytes = attachment.bytes.to_vec();
    let part = if attachment.inline {
        MimePart::new(
            ContentType::new(attachment.content_type).attribute("name", attachment.filename),
            bytes,
        )
        .inline()
    } else {
        MimePart::new(attachment.content_type, bytes).attachment(attachment.filename)
    };
    match attachment.content_id {
        Some(content_id) => part.cid(content_id),
        None => part,
    }
}

/// The MIME tree of a message whose body embeds parts: inline parts sit in
/// multipart/related beside the HTML that names them, and files follow in
/// multipart/mixed.
fn body_with_parts<'a>(message: &Compose<'a>) -> MimePart<'a> {
    let (mut related, files): (Vec<_>, Vec<_>) = message
        .attachments
        .iter()
        .partition(|a| a.inline && a.content_id.is_some() && message.html.is_some());

    let html = message.html.map(|html| {
        let html = MimePart::new("text/html", html);
        if related.is_empty() {
            return html;
        }
        let mut parts = vec![html];
        parts.extend(related.drain(..).map(binary_part));
        MimePart::new("multipart/related", parts)
    });
    let text = message.text.map(|text| MimePart::new("text/plain", text));
    let content = match (text, html) {
        (Some(text), Some(html)) => MimePart::new("multipart/alternative", vec![text, html]),
        (Some(part), None) | (None, Some(part)) => part,
        (None, None) => MimePart::new("text/plain", "\n"),
    };
    if files.is_empty() {
        return content;
    }
    let mut parts = vec![content];
    parts.extend(files.into_iter().map(binary_part));
    MimePart::new("multipart/mixed", parts)
}

/// Whether the body draws the part with this Content-ID.
pub fn references_cid(html: &str, content_id: &str) -> bool {
    [content_id.to_string(), content_id.replace('@', "%40")]
        .iter()
        .any(|name| {
            let needle = format!("cid:{name}");
            html.match_indices(&needle).any(|(start, _)| {
                // A longer id that merely starts with this one is another part.
                !matches!(
                    html[start + needle.len()..].chars().next(),
                    Some(next) if next.is_ascii_alphanumeric() || "@._-%".contains(next)
                )
            })
        })
}

/// A picture that was written into the HTML as a data: URL.
pub struct DataImage {
    pub content_id: String,
    pub content_type: String,
    pub filename: String,
    pub bytes: Vec<u8>,
}

/// Turns every `src="data:image/...;base64,..."` into a cid: reference and the
/// part it names. Gmail and Outlook do not draw data: URLs, but they do draw
/// inline parts, so a signature picture arrives visible.
pub fn extract_data_images(html: &str) -> (String, Vec<DataImage>) {
    const PREFIX: &str = "src=\"data:image/";
    let mut out = String::with_capacity(html.len());
    let mut images: Vec<DataImage> = Vec::new();
    let mut seen = std::collections::HashMap::new();
    let mut rest = html;
    while let Some(start) = rest.find(PREFIX) {
        let value_start = start + "src=\"".len();
        let Some(length) = rest[value_start..].find('"') else {
            break;
        };
        let value = &rest[value_start..value_start + length];
        out.push_str(&rest[..value_start]);
        rest = &rest[value_start + length..];

        if let Some(content_id) = seen.get(value) {
            out.push_str(&format!("cid:{content_id}"));
            continue;
        }
        let decoded = value
            .strip_prefix("data:")
            .and_then(|value| value.split_once(";base64,"))
            .and_then(|(content_type, data)| {
                let subtype = content_type.strip_prefix("image/")?;
                if !subtype
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c))
                {
                    return None;
                }
                let bytes = STANDARD.decode(data).ok()?;
                Some((content_type, subtype, bytes))
            });
        let Some((content_type, subtype, bytes)) = decoded else {
            out.push_str(value);
            continue;
        };
        let content_id = format!("copod-{}@inline", uuid::Uuid::now_v7().simple());
        out.push_str(&format!("cid:{content_id}"));
        seen.insert(value, content_id.clone());
        images.push(DataImage {
            content_id,
            content_type: content_type.to_string(),
            filename: format!("image-{}.{subtype}", images.len() + 1),
            bytes,
        });
    }
    out.push_str(rest);
    (out, images)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_composed_message_ids_itself_on_the_configured_hostname() {
        let id = message_id("mx.example.test");
        assert!(id.ends_with("@mx.example.test"), "{id}");
        assert!(!id.contains('<'), "mail-builder adds the brackets: {id}");
        assert_ne!(id, message_id("mx.example.test"), "two messages, two ids");
    }

    #[test]
    fn keeps_a_display_name_in_the_from_header() {
        let raw = build(&Compose {
            from: "\"Info\" <info@example.test>",
            to: &["bob@example.test".to_string()],
            cc: &[],
            bcc: &[],
            subject: "Hello",
            text: Some("body"),
            html: None,
            attachments: &[],
            message_id: None,
            in_reply_to: None,
            references: None,
        })
        .unwrap();
        let text = String::from_utf8_lossy(&raw).to_string();
        // The name must be a name, not part of an angle-bracketed address.
        assert!(!text.contains("<<"), "{text}");
        assert!(
            text.contains("From: \"Info\" <info@example.test>"),
            "{text}"
        );
        assert_eq!(
            crate::meta::extract(&raw).header_from.as_deref(),
            Some("info@example.test"),
            "{text}"
        );
    }

    #[test]
    fn builds_a_message_with_a_subject_and_body() {
        let raw = simple(
            "alice@example.test",
            &["bob@example.test".to_string()],
            "Reset your password",
            Some("Use this link"),
            None,
        )
        .unwrap();
        let text = String::from_utf8_lossy(&raw);
        assert!(text.contains("Subject: Reset your password"));
        assert!(text.contains("To: <bob@example.test>"));
        assert!(text.contains("Use this link"));
    }

    #[test]
    fn builds_a_draft_with_recipients_attachments_and_threading() {
        let raw = build(&Compose {
            from: "alice@example.test",
            to: &["bob@example.test".to_string()],
            cc: &["carol@example.test".to_string()],
            bcc: &[],
            subject: "With attachment",
            text: Some("body"),
            html: None,
            attachments: &[Attachment {
                filename: "note.txt",
                content_type: "text/plain",
                bytes: b"hi",
                content_id: None,
                inline: false,
            }],
            message_id: Some("id@example.test"),
            in_reply_to: Some("root@example.test"),
            references: Some("root@example.test"),
        })
        .unwrap();
        let text = String::from_utf8_lossy(&raw);
        assert!(text.contains("Cc:"), "{text}");
        assert!(text.contains("Message-ID: <id@example.test>"), "{text}");
        assert!(text.contains("In-Reply-To: <root@example.test>"), "{text}");
        assert!(text.contains("References: <root@example.test>"), "{text}");
        assert!(text.contains("note.txt"), "{text}");

        // The stored message round-trips through the body parser.
        let parsed = crate::body::extract(&raw);
        assert_eq!(parsed.text.as_deref(), Some("body"));
        assert_eq!(parsed.attachments.len(), 1);
        assert_eq!(parsed.attachments[0].filename.as_deref(), Some("note.txt"));
        assert_eq!(parsed.attachments[0].bytes, b"hi");
    }

    #[test]
    fn nests_an_inline_image_beside_the_html_and_lists_a_video_as_a_file() {
        let html = "<img src=\"cid:copod-a@inline\"><video src=\"cid:copod-b@inline\"></video>";
        let raw = build(&Compose {
            from: "alice@example.test",
            to: &["bob@example.test".to_string()],
            cc: &[],
            bcc: &[],
            subject: "Media",
            text: Some("media"),
            html: Some(html),
            attachments: &[
                Attachment {
                    filename: "a.gif",
                    content_type: "image/gif",
                    bytes: b"GIF89a",
                    content_id: Some("copod-a@inline"),
                    inline: true,
                },
                Attachment {
                    filename: "b.mp4",
                    content_type: "video/mp4",
                    bytes: b"video",
                    content_id: Some("copod-b@inline"),
                    inline: false,
                },
            ],
            message_id: None,
            in_reply_to: None,
            references: None,
        })
        .unwrap();
        let text = String::from_utf8_lossy(&raw);
        assert!(text.contains("multipart/related"), "{text}");
        let body = crate::body::extract(&raw);
        assert_eq!(body.attachments.len(), 2, "{text}");
        assert_eq!(
            body.attachments[0].content_id.as_deref(),
            Some("copod-a@inline")
        );
        assert_eq!(body.attachments[0].filename.as_deref(), Some("a.gif"));
        assert_eq!(body.attachments[0].bytes, b"GIF89a");
        assert!(!body.attachments[0].attached);
        assert!(body.attachments[1].attached);
        assert_eq!(body.html.as_deref(), Some(html));
    }

    #[test]
    fn turns_data_images_into_referenced_parts() {
        let html = "<img src=\"data:image/gif;base64,R0lGODlh\"><img src=\"data:image/gif;base64,R0lGODlh\">";
        let (rewritten, images) = extract_data_images(html);
        assert_eq!(images.len(), 1);
        assert_eq!(images[0].bytes, b"GIF89a");
        assert_eq!(rewritten.matches("cid:").count(), 2);
        assert!(references_cid(&rewritten, &images[0].content_id));
        assert!(!references_cid("<img src=\"cid:ab\">", "a"));
    }
}
