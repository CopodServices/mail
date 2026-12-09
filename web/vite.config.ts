import { request } from "node:http";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";
import { solidStart } from "@solidjs/start/config";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";
import { defineConfig, type Plugin } from "vite";

// The webmail is fully client-rendered (`ssr: false`) and prerendered to static
// files: one index.html per route, served by nginx, which also proxies /api/*
// (including the /api/realtime WebSocket). Message selection travels in the
// query string (?message=<id>), so there is no per-message route.
const ROUTES = [
	"/",
	"/login",
	"/inbox",
	"/starred",
	"/snoozed",
	"/sent",
	"/scheduled",
	"/drafts",
	"/archived",
	"/spam",
	"/trash",
	"/folders",
	"/compose",
	"/settings",
	"/settings/inbox",
	"/settings/clients",
	"/settings/forwarding",
	"/settings/spam",
	"/admin",
	"/admin/domains",
	"/admin/mailboxes",
	"/admin/queue",
	"/admin/spam",
	"/admin/audit",
	"/admin/roles",
	"/admin/admins",
	"/admin/users",
	"/admin/api-keys",
];

const API = process.env.MAIL_API_URL ?? "http://127.0.0.1:8080";

/**
 * Dev only: forwards /api/* (and the /api/realtime WebSocket upgrade) to the
 * mail API. Vite's own `server.proxy` is shadowed by Nitro's dev middleware,
 * so this registers first. The built site has no server; nginx does it there.
 */
function devApiProxy(): Plugin {
	const target = new URL(API);
	const port = Number(target.port || 80);
	return {
		name: "copod:dev-api-proxy",
		apply: "serve",
		configureServer(server) {
			server.middlewares.use((req, res, next) => {
				if (!req.url?.startsWith("/api/")) return next();
				const upstream = request(
					{
						host: target.hostname,
						port,
						path: req.url,
						method: req.method,
						headers: req.headers,
					},
					(response) => {
						res.writeHead(response.statusCode ?? 502, response.headers);
						response.pipe(res);
					},
				);
				upstream.on("error", () => {
					res.statusCode = 502;
					res.end();
				});
				req.pipe(upstream);
			});
			server.httpServer?.on("upgrade", (req, socket, head) => {
				if (!req.url?.startsWith("/api/")) return;
				const upstream = connect(port, target.hostname, () => {
					const headers = Object.entries(req.headers)
						.map(([key, value]) => `${key}: ${value}`)
						.join("\r\n");
					upstream.write(
						`${req.method} ${req.url} HTTP/1.1\r\n${headers}\r\n\r\n`,
					);
					upstream.write(head);
					socket.pipe(upstream).pipe(socket);
				});
				upstream.on("error", () => socket.destroy());
				socket.on("error", () => upstream.destroy());
			});
		},
	};
}

export default defineConfig({
	resolve: {
		alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
	},
	plugins: [devApiProxy(), tailwindcss(), solidStart({ ssr: false }), nitro()],
	nitro: {
		preset: "static",
		prerender: { routes: ROUTES, crawlLinks: false },
	},
	server: { port: 3002 },
});
