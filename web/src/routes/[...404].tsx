import { Navigate } from "@solidjs/router";

/** Unknown paths land on the inbox, as the static fallback serves index.html. */
export default function NotFound() {
	return <Navigate href="/inbox" />;
}
