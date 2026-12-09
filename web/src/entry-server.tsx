// @refresh reload
import { createHandler, StartServer } from "@solidjs/start/server";
import { sidebarBootstrapScript } from "@/components/sidebar-state-utils";
import { themeBootstrapScript } from "@/components/theme-utils";

// The webmail is client-rendered: this document is the static shell every route
// shares. The saved language is applied once the app mounts; the theme and the
// sidebar width are applied by the inline scripts below before the first paint.
export default createHandler(() => (
	<StartServer
		document={({ assets, children, scripts }) => (
			<html lang="en" dir="ltr">
				<head>
					<meta charset="utf-8" />
					<meta name="viewport" content="width=device-width, initial-scale=1" />
					<meta
						name="robots"
						content="noindex, nofollow, noarchive, nosnippet, noimageindex"
					/>
					<meta
						name="googlebot"
						content="noindex, nofollow, noarchive, nosnippet, noimageindex"
					/>
					<meta name="apple-mobile-web-app-capable" content="yes" />
					<meta name="apple-mobile-web-app-title" content="cPOD Mail" />
					<link rel="manifest" href="/manifest.webmanifest" />
					<link rel="icon" href="/icon-96.png" />
					<link rel="apple-touch-icon" href="/icon-192.png" />
					<script innerHTML={sidebarBootstrapScript} />
					<script innerHTML={themeBootstrapScript} />
					{assets}
				</head>
				<body class="antialiased">
					<div id="app">{children}</div>
					{scripts}
				</body>
			</html>
		)}
	/>
));
