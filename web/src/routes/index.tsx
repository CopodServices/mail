import { Navigate } from "@solidjs/router";

/** Static hosting has no server redirect, so the entry point routes client-side. */
export default function HomePage() {
	return <Navigate href="/inbox" />;
}
