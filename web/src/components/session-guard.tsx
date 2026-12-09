import { useLocation, useNavigate } from "@solidjs/router";
import {
	createEffect,
	createSignal,
	on,
	onCleanup,
	type ParentProps,
	Show,
} from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { fetchSession } from "@/lib/api/session";
import { loginHref } from "@/lib/api/session-utils";

/**
 * Client-side session gate for the dashboard. A static export has no server
 * middleware, so the check runs in the browser: the chrome is withheld until
 * the session resolves, and an unauthenticated visitor goes to /login with the
 * page they wanted as ?next=.
 */
export function SessionGuard(props: ParentProps) {
	const navigate = useNavigate();
	const location = useLocation();
	const { t } = useLanguage();
	const [signedIn, setSignedIn] = createSignal(false);

	createEffect(
		on(
			() => location.pathname,
			(pathname) => {
				let cancelled = false;
				void fetchSession().then((session) => {
					if (cancelled) return;
					if (session?.kind === "user") {
						// No mailbox, so no webmail: the admin area is all it has.
						navigate("/admin", { replace: true });
						return;
					}
					if (session) {
						setSignedIn(true);
						return;
					}
					navigate(loginHref(pathname), { replace: true });
				});
				onCleanup(() => {
					cancelled = true;
				});
			},
		),
	);

	return (
		<Show
			when={signedIn()}
			fallback={
				<div class="flex h-dvh items-center justify-center bg-[#f6f8fc] text-sm text-neutral-500">
					{t("session.loading")}
				</div>
			}
		>
			{props.children}
		</Show>
	);
}
