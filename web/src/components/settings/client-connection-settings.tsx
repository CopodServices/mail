import { Check, Copy } from "lucide-solid";
import { createSignal, onMount, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { fetchClientConnection } from "@/lib/api/endpoints";
import type { ClientConnection } from "@/lib/api/types";
import type { Translator } from "@/lib/i18n/utils";

/** One copyable row of the connection table. */
function ConnectionField(props: { label: string; value: string }) {
	const { t } = useLanguage();
	const [copied, setCopied] = createSignal(false);

	async function copy() {
		try {
			await navigator.clipboard.writeText(props.value);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		} catch {
			setCopied(false);
		}
	}

	return (
		<div class="flex items-center justify-between gap-3 py-3">
			<dt class="text-sm text-neutral-500">{props.label}</dt>
			<dd class="flex min-w-0 items-center gap-2">
				<span class="truncate font-mono text-sm text-neutral-900">
					{props.value}
				</span>
				<button
					type="button"
					onClick={() => void copy()}
					aria-label={t("source.copy")}
					title={copied() ? t("source.copied") : t("source.copy")}
					class="shrink-0 rounded-md p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
				>
					<Show when={copied()} fallback={<Copy class="h-4 w-4" />}>
						<Check class="h-4 w-4" />
					</Show>
				</button>
			</dd>
		</div>
	);
}

/** The TLS mode as a client reads it back. */
function securityLabel(t: Translator, value: string): string {
	if (value === "starttls") return t("settings.clients.starttls");
	if (value === "tls") return "TLS";
	return t("settings.clients.none");
}

/**
 * One protocol's settings, under the protocol's own name. The name is not
 * translated: IMAP, POP3 and SMTP are what the client asks for too. A protocol
 * this server does not answer says so instead of showing a dead endpoint.
 */
function ConnectionBlock(props: {
	label: string;
	supported: boolean;
	host: string;
	port: string;
	security: string;
	username?: string | null;
}) {
	const { t } = useLanguage();
	return (
		<div class="space-y-1">
			<h3 class="text-sm font-semibold text-neutral-900">{props.label}</h3>
			<Show
				when={props.supported}
				fallback={
					<p class="text-sm text-neutral-500">
						{t("settings.clients.notEnabled")}
					</p>
				}
			>
				<dl class="divide-y divide-neutral-100">
					<ConnectionField
						label={t("settings.clients.server")}
						value={props.host}
					/>
					<ConnectionField
						label={t("settings.clients.port")}
						value={props.port}
					/>
					<ConnectionField
						label={t("settings.clients.security")}
						value={props.security}
					/>
					<Show when={props.username}>
						{(username) => (
							<ConnectionField
								label={t("settings.clients.username")}
								value={username()}
							/>
						)}
					</Show>
				</dl>
			</Show>
		</div>
	);
}

/**
 * The settings another mail app uses for this mailbox: the SMTP submission it
 * sends with, and the IMAP and POP3 readers when this server offers them. The
 * values are read from the server, so the hosts and ports match the deployment.
 */
export function ClientConnectionSettings() {
	const { t } = useLanguage();
	const [connection, setConnection] = createSignal<ClientConnection | null>(
		null,
	);
	const [failed, setFailed] = createSignal(false);

	onMount(() => {
		fetchClientConnection()
			.then(setConnection)
			.catch(() => setFailed(true));
	});

	return (
		<Show
			when={!failed()}
			fallback={
				<p class="text-sm text-red-600">{t("settings.clients.loadFailed")}</p>
			}
		>
			<Show
				when={connection()}
				fallback={<p class="text-sm text-neutral-500">…</p>}
			>
				{(c) => (
					<div class="space-y-6">
						<p class="text-sm text-neutral-500">
							{t("settings.clients.description")}
						</p>
						<ConnectionBlock
							label="IMAP"
							supported={c().imapSupported}
							host={c().imapHost}
							port={String(c().imapPort)}
							security={securityLabel(t, c().imapSecurity)}
							username={c().username}
						/>
						<ConnectionBlock
							label="POP3"
							supported={c().pop3Supported}
							host={c().pop3Host}
							port={String(c().pop3Port)}
							security={securityLabel(t, c().pop3Security)}
							username={c().username}
						/>
						<ConnectionBlock
							label="SMTP"
							supported
							host={c().smtpHost}
							port={String(c().smtpPort)}
							security={securityLabel(t, c().smtpSecurity)}
							username={c().username}
						/>
					</div>
				)}
			</Show>
		</Show>
	);
}
