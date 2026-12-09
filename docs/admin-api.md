# cPOD Mail admin API

The API behind the admin panel (admin-web). It is a standalone service:
its own database (admin accounts, audit log), its own sessions, and no access to
the mail database. Mail is managed only through the mail HTTP API with the
operator key (see mail-api.md). Interactive docs are at `/scalar`.

## Configuration

See `admin-api/.env.example`. `ADMIN_DATABASE_URL`, `ADMIN_SESSION_SECRET` (32+
characters) are required; `MAIL_API_URL` and `MAIL_API_KEY` point at the mail
service and hold its `API_KEY`. `ADMIN_USERNAME` / `ADMIN_PASSWORD` seed the
first admin when none exists. Migrations run at start; `admin-api migrate`
runs them and exits.

## Authentication

`POST /api/session {username, password}` sets `cpod_admin_session` (httpOnly,
SameSite=Strict, 12 h) and the readable `cpod_admin_csrf`; writes send the latter
in `X-CSRF-Token`. The token carries its own audience, so a webmail session never
opens the panel, and the admin is re-read from the database on every request, so
a deleted or disabled admin loses access at once. Five failed sign-ins per
username or address per minute answer 429. Every other route needs the session.

## Routes

| Path | Purpose |
| --- | --- |
| `POST/GET/DELETE /api/session` | Sign in, current admin, sign out |
| `GET/POST /api/users`, `PATCH/DELETE /api/users/{id}` | Admin accounts. Nobody deletes or disables themselves, and the last active admin stays; changing your own password needs `current_password` |
| `GET /api/audit` | Audit trail, newest first (?actor, ?action or `prefix.`, ?q, ?limit, ?cursor) |
| `GET /api/stats`, `GET /api/spam` | Relayed from the mail API |
| `GET/POST /api/domains`, `PATCH/DELETE /api/domains/{name}` | Domains with `mailbox_count` |
| `GET/POST /api/mailboxes` (?domain), `PATCH/DELETE /api/mailboxes/{address}` | Mailboxes; create accepts `quota_bytes` |
| `GET /api/queue`, `POST /api/queue/{id}/retry`, `POST /api/queue/{id}/cancel` | The outbound queue |

Responses use the mail API's envelopes (`{"data"}`, `{"data","meta"}`) and
RFC 9457 problems. A mail API that refuses the operator key answers 502, not
401, so a misconfigured service never signs the admin out. Each successful
change is written to the audit log; passwords are never stored in it.
