"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { ErrorNotice } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api/client";
import { safeNext } from "@/lib/api/session";

/**
 * Admin sign-in. The admin API checks the password and sets the session
 * cookie; the browser keeps no secret of its own.
 */
export default function LoginPage() {
	const router = useRouter();
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const next = () =>
		safeNext(new URLSearchParams(window.location.search).get("next"));

	// Someone already signed in goes straight on.
	useEffect(() => {
		void api.session
			.get()
			.then((session) => {
				if (session) router.replace(next());
			})
			.catch(() => undefined);
	}, [router]);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		setBusy(true);
		setError(null);
		try {
			await api.session.signIn(username.trim(), password);
			router.replace(next());
		} catch (err) {
			setError(err instanceof Error ? err.message : "Sign-in failed");
			setPassword("");
		} finally {
			setBusy(false);
		}
	}

	return (
		<main className="flex min-h-dvh items-center justify-center px-4">
			<form
				onSubmit={submit}
				className="w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-8 shadow-sm"
			>
				<p className="text-sm font-semibold text-blue-600">cPOD Mail Admin</p>
				<h1 className="mt-1 text-xl font-semibold text-neutral-900">Sign in</h1>
				<p className="mt-1 text-sm text-neutral-500">
					Use your admin account. Mailbox passwords do not open the panel.
				</p>
				<div className="mt-6 space-y-4">
					<div className="space-y-1.5">
						<Label htmlFor="username">Username</Label>
						<Input
							id="username"
							name="username"
							autoComplete="username"
							autoCapitalize="none"
							spellCheck={false}
							required
							autoFocus
							value={username}
							onChange={(event) => setUsername(event.target.value)}
						/>
					</div>
					<div className="space-y-1.5">
						<Label htmlFor="password">Password</Label>
						<Input
							id="password"
							name="password"
							type="password"
							autoComplete="current-password"
							required
							value={password}
							onChange={(event) => setPassword(event.target.value)}
						/>
					</div>
				</div>
				<ErrorNotice message={error} className="mt-4 mb-0" />
				<Button type="submit" className="mt-6 w-full" disabled={busy}>
					{busy ? "Signing in…" : "Sign in"}
				</Button>
			</form>
		</main>
	);
}
