import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
	title: "cPOD Mail Admin",
	description: "cPOD Mail admin panel",
	icons: { icon: "/icon-96.png", apple: "/icon-192.png" },
	robots: { index: false, follow: false, nocache: true },
};

// Fully client-rendered: the shell ships as static HTML and every page loads
// its data in the browser from the admin API.
export default function RootLayout({
	children,
}: Readonly<{ children: React.ReactNode }>) {
	return (
		<html lang="en">
			<body className="antialiased">{children}</body>
		</html>
	);
}
