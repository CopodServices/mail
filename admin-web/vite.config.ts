import { fileURLToPath } from "node:url";
import { solidStart } from "@solidjs/start/config";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

// The panel is fully client-rendered (`ssr: false`) and prerendered to static
// files: one index.html per route, served by nginx, which also proxies /api/*.
const ROUTES = [
	"/",
	"/login",
	"/domains",
	"/mailboxes",
	"/queue",
	"/spam",
	"/audit",
	"/admins",
];

const API = process.env.ADMIN_API_URL ?? "http://127.0.0.1:8090";

export default defineConfig(({ command }) => ({
	resolve: {
		alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
	},
	plugins: [tailwindcss(), solidStart({ ssr: false }), nitro()],
	nitro: {
		preset: "static",
		prerender: { routes: ROUTES, crawlLinks: false },
		// `bun dev` forwards /api/* to the admin API; the built site has no
		// server, so nginx does it there.
		routeRules: {
			...(command === "serve" && { "/api/**": { proxy: `${API}/api/**` } }),
		},
	},
	server: { port: 3003 },
}));
