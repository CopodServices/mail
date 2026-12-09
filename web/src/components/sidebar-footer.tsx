import { useNavigate } from "@solidjs/router";
import { HardDrive, Keyboard, LogOut, ShieldCheck } from "lucide-solid";
import { createResource, Show } from "solid-js";
import { useMailboxStorage } from "@/hooks/use-mailbox-storage";
import { apiUrl } from "@/lib/api/base";
import { signOut } from "@/lib/api/session";
import { LOGIN_PATH } from "@/lib/api/session-utils";
import { cn } from "@/lib/utils";
import { useLanguage } from "./language-provider";
import { useSelectedMailbox } from "./mailbox-provider";
import { useShortcuts } from "./shortcuts";
import { storageLabel, storagePercent } from "./sidebar-footer-utils";
import { useSidebar } from "./sidebar-state";
import { Tooltip } from "./ui/tooltip";

/** Whether the signed-in mailbox may open the admin area (any grant at all). */
async function fetchIsAdmin(): Promise<boolean> {
	try {
		const response = await fetch(apiUrl("/api/admin/session"), {
			credentials: "same-origin",
			cache: "no-store",
		});
		return response.ok;
	} catch {
		return false;
	}
}

/** Sidebar footer: the mailbox storage meter, quick keys and the account menu. */
export function SidebarFooter() {
	const { t } = useLanguage();
	const navigate = useNavigate();
	const sidebar = useSidebar();
	const mailbox = useSelectedMailbox();
	const storage = useMailboxStorage(
		() => mailbox.selectedMailbox?.id,
		() => !mailbox.isLoading,
	);
	const shortcuts = useShortcuts();
	const [isAdmin] = createResource(fetchIsAdmin);

	const label = () => {
		const current = storage();
		return current
			? storageLabel(
					current.usedBytes,
					current.quotaBytes,
					t("storage.unlimited"),
				)
			: null;
	};
	const percent = () => {
		const current = storage();
		return current
			? storagePercent(current.usedBytes, current.quotaBytes)
			: null;
	};

	// The icon rail has no room for the meter; keep the tooltip instead.
	return (
		<Show
			when={!sidebar.minimal}
			fallback={
				<Show when={label()}>
					<Tooltip
						label={`${t("storage.title")}: ${label()}`}
						placement="right"
						class="w-full justify-center"
					>
						<span class="flex h-8 w-8 items-center justify-center rounded-full text-neutral-500">
							<HardDrive class="h-4 w-4 text-neutral-400" />
						</span>
					</Tooltip>
				</Show>
			}
		>
			<div class="px-3 pt-3 flex flex-col gap-2">
				<Show when={label()}>
					<div class="rounded-lg bg-neutral-100 px-2.5 py-2">
						<div class="flex items-center justify-between gap-2 text-xs text-neutral-500">
							<span class="flex items-center gap-1.5">
								<HardDrive class="h-3.5 w-3.5 text-neutral-400" />
								{t("storage.title")}
							</span>
							<span
								class="truncate font-medium text-neutral-700 tabular-nums"
								title={label()!}
							>
								{label()}
							</span>
						</div>
						<Show when={percent() !== null}>
							<div
								role="progressbar"
								aria-valuemin={0}
								aria-valuemax={100}
								aria-valuenow={percent()!}
								aria-label={`${t("storage.title")}: ${label()}`}
								class="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-neutral-200"
							>
								<div
									class={cn(
										"h-full rounded-full transition-[width] duration-200",
										percent()! >= 90 ? "bg-red-500" : "bg-blue-500",
									)}
									style={{ width: `${percent()}%` }}
								/>
							</div>
						</Show>
					</div>
				</Show>

				<Show
					when={
						shortcuts.shortcutsEnabled && !shortcuts.shortcutsPreferenceLoading
					}
				>
					<button
						type="button"
						onClick={() => shortcuts.openHelpModal()}
						class="flex items-center justify-between w-full px-2.5 py-1.5 text-xs text-neutral-500 hover:text-neutral-800 hover:bg-neutral-200/60 rounded-lg transition-colors"
					>
						<span class="flex items-center gap-1.5">
							<Keyboard class="w-3.5 h-3.5 text-neutral-400" />
							{t("navigation.shortcuts")}
						</span>
						<kbd class="px-1.5 py-0.5 font-mono text-[10px] bg-white border border-neutral-200 rounded text-neutral-500 shadow-2xs">
							?
						</kbd>
					</button>
				</Show>
				<Show when={isAdmin()}>
					<a
						href="/admin"
						class="flex items-center gap-1.5 w-full px-2.5 py-1.5 text-xs text-neutral-500 hover:text-neutral-800 hover:bg-neutral-200/60 rounded-lg transition-colors"
					>
						<ShieldCheck class="w-3.5 h-3.5 text-neutral-400" />
						{t("session.admin")}
					</a>
				</Show>
				<button
					type="button"
					onClick={() => {
						void signOut().finally(() =>
							navigate(LOGIN_PATH, { replace: true }),
						);
					}}
					class="flex items-center gap-1.5 w-full px-2.5 py-1.5 text-xs text-neutral-500 hover:text-neutral-800 hover:bg-neutral-200/60 rounded-lg transition-colors"
				>
					<LogOut class="w-3.5 h-3.5 text-neutral-400" />
					{t("session.signOut")}
				</button>
				<PoweredBy />
			</div>
		</Show>
	);
}

/**
 * Footer source link. The client reimplements the Mailflare mail client UI;
 * the upstream project is credited in /NOTICE and the repository README rather
 * than in the product surface. The link keeps the AGPL-3.0 section 13
 * network-source obligation satisfied.
 */
function PoweredBy(props: { class?: string }) {
	const sourceUrl =
		import.meta.env.VITE_SOURCE_URL ?? "https://github.com/copodservices/mail";
	return (
		<p class={`${props.class ?? "px-1"} text-[11px] text-neutral-400`}>
			<a
				href={sourceUrl}
				target="_blank"
				rel="noreferrer"
				class="hover:underline text-neutral-500"
				title="Source code for this mail client (AGPL-3.0)"
			>
				Source
			</a>
		</p>
	);
}
