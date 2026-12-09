# cPOD Mail admin panel (admin-web)

The web UI for [admin-api](../admin-api): sign in as an admin, then manage
domains, mailboxes, the outbound queue, the audit log and other admins, and read
the spam filter's settings. It is a static, client-rendered
[SolidStart](https://start.solidjs.com) site (Solid 1, Vite 8, Tailwind 4,
Kobalte, Biome) served by nginx, which also proxies `/api/*` to admin-api. There
is no Node server, and the bundle holds no secret: sign-in sets an httpOnly
cookie, and writes carry a CSRF header.

## Develop

    cp .env.example .env     # ADMIN_API_URL for the dev proxy
    bun install              # needs Node >= 24 (SolidStart v2); bun only installs
    bun run dev              # http://localhost:3003, /api/* goes to ADMIN_API_URL
    bun run lint && bun test
    bun run build            # prerendered site in .output/public (one index.html per route)

The dev server needs admin-api on :8090 (`make admin-api-dev`); admin-api needs
the mail service. From the repo root, `make admin-up` runs all three in
containers.

## Layout

| Path | Contents |
| --- | --- |
| `src/routes` | File routes. `(panel)/` is the signed-in area behind `AdminShell`; `login/` is public |
| `src/components` | Shell and session gate, language provider and selector, dialogs, `ui/` primitives |
| `src/lib/api` | The one fetch client (CSRF, 401 redirect), API types, cookie helpers |
| `src/lib/i18n` | Locale registry, translator, `en.json` (the source catalog) |
| `public/locales` | One catalog per other language, fetched when first chosen |
| `nginx/` | Server config template: `/api/` proxy, security headers, cache rules |

## Languages

The interface follows `web/`: English is bundled, and each other language is a
static `public/locales/<code>.json` loaded on demand and remembered in the
`copod-locale` cookie. Right-to-left languages (Arabic, Urdu, Persian) flip the
layout. To add or change a string, edit `src/lib/i18n/en.json` first;
`bun test` then fails until every catalog has the key, and no catalog may use a
placeholder English lacks. The non-English catalogs were machine-translated and
have not been reviewed by native speakers.

## Container

    docker build -t copod-mail-admin-web admin-web
    docker run -p 3003:8080 -e ADMIN_API_URL=http://admin-api:8090 copod-mail-admin-web

`ADMIN_API_URL` is a bare origin (no trailing slash); nginx substitutes it at
start, so the image does not change per environment.
