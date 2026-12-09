import { createSignal, For, onMount, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	fetchSpamSettings,
	updateSpamList,
	updateSpamThreshold,
} from "@/lib/api/endpoints";
import type { SpamSettings } from "@/lib/api/types";

/**
 * Per-mailbox antispam settings: the junk threshold (blank follows the global
 * default) and the sender allow/block lists the engine consults before filing.
 */
export function SpamSettingsForm() {
	const { t } = useLanguage();
	const [settings, setSettings] = createSignal<SpamSettings | null>(null);
	const [threshold, setThreshold] = createSignal("");
	const [address, setAddress] = createSignal("");
	const [target, setTarget] = createSignal<"allow" | "block">("block");
	const [status, setStatus] = createSignal<"idle" | "saved" | "failed">("idle");
	const [busy, setBusy] = createSignal(false);

	onMount(() => {
		void fetchSpamSettings()
			.then((value) => {
				setSettings(value);
				setThreshold(value.threshold == null ? "" : String(value.threshold));
			})
			.catch(() => setStatus("failed"));
	});

	async function saveThreshold() {
		const trimmed = threshold().trim();
		const value = trimmed === "" ? null : Number(trimmed);
		if (value != null && !Number.isFinite(value)) {
			setStatus("failed");
			return;
		}
		setBusy(true);
		setStatus("idle");
		try {
			setSettings(await updateSpamThreshold(value));
			setStatus("saved");
		} catch {
			setStatus("failed");
		} finally {
			setBusy(false);
		}
	}

	async function add() {
		const value = address().trim();
		if (!value) return;
		setBusy(true);
		setStatus("idle");
		try {
			await updateSpamList(value, target());
			setSettings(await fetchSpamSettings());
			setAddress("");
			setStatus("saved");
		} catch {
			setStatus("failed");
		} finally {
			setBusy(false);
		}
	}

	async function remove(entry: string) {
		setBusy(true);
		setStatus("idle");
		try {
			await updateSpamList(entry, "none");
			setSettings(await fetchSpamSettings());
			setStatus("saved");
		} catch {
			setStatus("failed");
		} finally {
			setBusy(false);
		}
	}

	const lists = () => {
		const current = settings();
		if (!current) return [];
		return [
			{
				kind: "allow",
				labelKey: "settings.spam.allowList",
				entries: current.allow,
			},
			{
				kind: "block",
				labelKey: "settings.spam.blockList",
				entries: current.block,
			},
		] as const;
	};

	return (
		<Show when={settings()}>
			{(current) => (
				<div class="space-y-8">
					<section class="space-y-3">
						<div>
							<h3 class="text-sm font-medium text-neutral-900">
								{t("settings.spam.threshold")}
							</h3>
							<p class="mt-1 text-xs text-neutral-500">
								{t("settings.spam.thresholdHint", {
									default: current().defaultThreshold,
								})}
							</p>
						</div>
						<div class="flex items-center gap-3">
							<Input
								type="number"
								step="0.5"
								min="0"
								value={threshold()}
								onInput={(event) => setThreshold(event.currentTarget.value)}
								placeholder={String(current().defaultThreshold)}
								class="max-w-32"
								aria-label={t("settings.spam.threshold")}
							/>
							<Button
								type="button"
								onClick={() => void saveThreshold()}
								disabled={busy()}
							>
								{t("settings.spam.save")}
							</Button>
						</div>
					</section>

					<section class="space-y-3">
						<div class="flex gap-2">
							<Button
								type="button"
								variant={target() === "block" ? "default" : "outline"}
								size="sm"
								onClick={() => setTarget("block")}
							>
								{t("settings.spam.blockList")}
							</Button>
							<Button
								type="button"
								variant={target() === "allow" ? "default" : "outline"}
								size="sm"
								onClick={() => setTarget("allow")}
							>
								{t("settings.spam.allowList")}
							</Button>
						</div>
						<div class="flex items-center gap-3">
							<Input
								type="email"
								value={address()}
								onInput={(event) => setAddress(event.currentTarget.value)}
								placeholder={t("settings.spam.addressPlaceholder")}
								autocomplete="off"
								aria-label={t("settings.spam.addressPlaceholder")}
							/>
							<Button
								type="button"
								onClick={() => void add()}
								disabled={busy() || !address().trim()}
							>
								{t("settings.spam.add")}
							</Button>
						</div>
						<div class="grid gap-4 sm:grid-cols-2">
							<For each={lists()}>
								{(list) => (
									<div class="space-y-2">
										<h3 class="text-sm font-medium text-neutral-900">
											{t(list.labelKey)}
										</h3>
										<Show
											when={list.entries.length > 0}
											fallback={
												<p class="text-xs text-neutral-500">
													{t("settings.spam.empty")}
												</p>
											}
										>
											<ul class="space-y-1">
												<For each={list.entries}>
													{(entry) => (
														<li class="flex items-center justify-between gap-2 text-sm">
															<span class="truncate">{entry}</span>
															<Button
																type="button"
																variant="ghost"
																size="roundedSM"
																onClick={() => void remove(entry)}
																disabled={busy()}
																aria-label={t("settings.spam.remove")}
															>
																x
															</Button>
														</li>
													)}
												</For>
											</ul>
										</Show>
									</div>
								)}
							</For>
						</div>
					</section>

					<Show when={status() === "saved"}>
						<p class="text-sm text-neutral-500">{t("settings.spam.saved")}</p>
					</Show>
					<Show when={status() === "failed"}>
						<p class="text-sm text-red-600">{t("settings.spam.saveFailed")}</p>
					</Show>
				</div>
			)}
		</Show>
	);
}
