// @refresh reload
import { createHandler, StartServer } from "@solidjs/start/server";

// The panel is client-rendered: this document is the static shell every route
// shares. The language and direction are set in the browser once the saved
// preference is known.
export default createHandler(() => (
	<StartServer
		document={({ assets, children, scripts }) => (
			<html lang="en">
				<head>
					<meta charset="utf-8" />
					<meta name="viewport" content="width=device-width, initial-scale=1" />
					<meta name="robots" content="noindex, nofollow, noarchive" />
					<link rel="icon" href="/favicon.ico" sizes="any" />
					<link rel="icon" type="image/png" sizes="96x96" href="/icon-96.png" />
					<link rel="apple-touch-icon" href="/icon-192.png" />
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
