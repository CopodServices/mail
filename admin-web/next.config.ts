import type { NextConfig } from "next";

// The admin panel is a static, client-rendered bundle: a production build emits
// plain HTML/CSS/JS into ./out, served by nginx, which also forwards /api/* to
// the admin API. In development the Next server forwards /api/* itself, so the
// browser talks to one origin in both cases and the session cookie stays
// same-origin.
const development = process.env.NODE_ENV === "development";
const adminApi = (process.env.ADMIN_API_URL ?? "http://127.0.0.1:8090").replace(
	/\/+$/,
	"",
);

const nextConfig: NextConfig = {
	...(development
		? {
				async rewrites() {
					return [
						{ source: "/api/:path*", destination: `${adminApi}/api/:path*` },
					];
				},
			}
		: { output: "export" }),
	// Static export cannot run the image optimizer.
	images: { unoptimized: true },
	// Emit folder/index.html per route so a plain static host resolves deep links.
	trailingSlash: true,
	reactStrictMode: true,
	// Keep /api/stats as is: the admin API has no trailing-slash routes.
	skipTrailingSlashRedirect: true,
	poweredByHeader: false,
	// next dev would otherwise write AGENTS.md/CLAUDE.md into this directory.
	agentRules: false,
};

export default nextConfig;
