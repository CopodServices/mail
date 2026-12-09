import { useNavigate, useSearchParams } from "@solidjs/router";
import { createSignal, onMount } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { LanguageSelect } from "@/components/language-select";
import { ErrorNotice } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, errorMessage } from "@/lib/api/client";
import { safeNext } from "@/lib/api/session";

/**
 * Admin sign-in. The admin API checks the password and sets the session
 * cookie; the browser keeps no secret of its own.
 */
export default function LoginPage() {
	const { t } = useLanguage();
	const navigate = useNavigate();
	const [params] = useSearchParams();
	const [username, setUsername] = createSignal("");
	const [password, setPassword] = createSignal("");
	const [error, setError] = createSignal<string | null>(null);
	const [busy, setBusy] = createSignal(false);

	const next = () =>
		safeNext(typeof params.next === "string" ? params.next : null);

	// Someone already signed in goes straight on.
	onMount(() => {
		void api.session
			.get()
			.then((session) => {
				if (session) navigate(next(), { replace: true });
			})
			.catch(() => undefined);
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy()) return;
		setBusy(true);
		setError(null);
		try {
			await api.session.signIn(username().trim(), password());
			navigate(next(), { replace: true });
		} catch (err) {
			setError(errorMessage(err, t) || t("login.failed"));
			setPassword("");
		} finally {
			setBusy(false);
		}
	}

	return (
		<main class="flex min-h-dvh items-center justify-center px-4">
			<form
				onSubmit={submit}
				class="w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-8 shadow-sm"
			>
				<p class="text-sm font-semibold text-blue-600">{t("app.name")}</p>
				<h1 class="mt-1 text-xl font-semibold text-neutral-900">
					{t("login.title")}
				</h1>
				<p class="mt-1 text-sm text-neutral-500">{t("login.subtitle")}</p>
				<div class="mt-6 space-y-4">
					<div class="space-y-1.5">
						<Label for="username">{t("login.username")}</Label>
						<Input
							id="username"
							name="username"
							autocomplete="username"
							autocapitalize="none"
							spellcheck={false}
							required
							autofocus
							value={username()}
							onInput={(event) => setUsername(event.currentTarget.value)}
						/>
					</div>
					<div class="space-y-1.5">
						<Label for="password">{t("login.password")}</Label>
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
				<ErrorNotice message={error()} class="mt-4 mb-0" />
				<Button type="submit" class="mt-6 w-full" disabled={busy()}>
					{busy() ? t("login.submitting") : t("login.submit")}
				</Button>
				<LanguageSelect class="mt-4 w-full" />
			</form>
		</main>
	);
}
