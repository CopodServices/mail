import { useNavigate, useSearchParams } from "@solidjs/router";
import { createSignal, onMount, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchSession, signIn } from "@/lib/api/session";
import { DEFAULT_AFTER_LOGIN, safeNext } from "@/lib/api/session-utils";
import type { TranslationKey } from "@/lib/i18n/types";

/**
 * The webmail sign-in page. The mailbox password is checked by the mail API,
 * which then sets the session cookie; the browser holds no secret of its own.
 */
export default function LoginPage() {
	const navigate = useNavigate();
	const [params] = useSearchParams();
	const { t } = useLanguage();
	const [address, setAddress] = createSignal("");
	const [password, setPassword] = createSignal("");
	const [error, setError] = createSignal<TranslationKey | null>(null);
	const [busy, setBusy] = createSignal(false);

	// A visitor who already has a session goes straight to their mail.
	onMount(() => {
		void fetchSession().then((session) => {
			if (session)
				navigate(session.kind === "user" ? "/admin" : DEFAULT_AFTER_LOGIN, {
					replace: true,
				});
		});
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy()) return;
		setBusy(true);
		setError(null);
		try {
			const session = await signIn(address().trim(), password());
			// A user with no mailbox has no webmail: it lands in the admin area.
			navigate(
				session.kind === "user"
					? "/admin"
					: safeNext(typeof params.next === "string" ? params.next : null),
				{ replace: true },
			);
		} catch (err) {
			setError(
				(err instanceof Error
					? err.message
					: "session.error.generic") as TranslationKey,
			);
		} finally {
			setBusy(false);
		}
	}

	return (
		<main class="flex min-h-dvh items-center justify-center bg-[#f6f8fc] px-4">
			<form
				onSubmit={submit}
				class="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm"
			>
				<h1 class="text-xl font-semibold text-neutral-900">
					{t("session.signInTitle")}
				</h1>
				<p class="mt-1 text-sm text-neutral-500">
					{t("session.signInDescription")}
				</p>
				<div class="mt-6 space-y-4">
					<div class="space-y-1.5">
						<Label for="address">{t("session.address")}</Label>
						<Input
							id="address"
							name="address"
							type="text"
							autocapitalize="none"
							autocomplete="username"
							required
							value={address()}
							onInput={(event) => setAddress(event.currentTarget.value)}
						/>
					</div>
					<div class="space-y-1.5">
						<Label for="password">{t("session.password")}</Label>
						<Input
							id="password"
							name="password"
							type="password"
							autocomplete="current-password"
							required
							value={password()}
							onInput={(event) => setPassword(event.currentTarget.value)}
						/>
					</div>
				</div>
				<Show when={error()}>
					{(key) => (
						<p class="mt-4 text-sm text-red-600" role="alert">
							{t(key())}
						</p>
					)}
				</Show>
				<Button type="submit" class="mt-6 w-full" disabled={busy()}>
					{busy() ? t("session.signingIn") : t("session.signIn")}
				</Button>
			</form>
		</main>
	);
}
