import { A, useLocation, useNavigate } from "@solidjs/router";
import {
	Activity,
	Globe,
	Inbox,
	LayoutDashboard,
	LogOut,
	Menu,
	ScrollText,
	ShieldAlert,
	Users,
	X,
} from "lucide-solid";
import {
	createContext,
	createEffect,
	createSignal,
	For,
	type JSX,
	on,
	onCleanup,
	onMount,
	type ParentProps,
	Show,
	useContext,
} from "solid-js";
import { Dynamic } from "solid-js/web";
import { useLanguage } from "@/components/language-provider";
import { LanguageSelect } from "@/components/language-select";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api/client";
import { LOGIN_PATH, loginHref } from "@/lib/api/session";
import type { AdminSession } from "@/lib/api/types";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

const NAV: {
	href: string;
	label: TranslationKey;
	icon: typeof Globe;
	/** Only a master admin sees it; a sub admin manages domains and mailboxes. */
	masterOnly?: boolean;
}[] = [
	{ href: "/", label: "nav.overview", icon: LayoutDashboard, masterOnly: true },
	{ href: "/domains", label: "nav.domains", icon: Globe },
	{ href: "/mailboxes", label: "nav.mailboxes", icon: Inbox },
	{ href: "/queue", label: "nav.queue", icon: Activity, masterOnly: true },
	{ href: "/spam", label: "nav.spam", icon: ShieldAlert, masterOnly: true },
	{ href: "/audit", label: "nav.audit", icon: ScrollText, masterOnly: true },
	{ href: "/admins", label: "nav.admins", icon: Users, masterOnly: true },
];

/** Where a sub admin lands: the first page they may open. */
export const SUB_HOME = "/domains";

/** Whether a role may open a path (a sub admin: only the non-master pages). */
export function canOpen(role: AdminSession["role"], pathname: string): boolean {
	if (role === "master") return true;
	return NAV.some((item) => !item.masterOnly && isActive(pathname, item.href));
}

const SessionContext = createContext<AdminSession>();

/** The signed-in admin; only valid under AdminShell. */
export function useAdmin(): AdminSession {
	const admin = useContext(SessionContext);
	if (!admin) throw new Error("useAdmin must be used inside AdminShell");
	return admin;
}

function isActive(pathname: string, href: string): boolean {
	const path = pathname.replace(/\/+$/, "") || "/";
	return href === "/" ? path === "/" : path.startsWith(href);
}

/**
 * The panel chrome and its session gate. A static site has no server
 * middleware, so the check runs in the browser: nothing renders until the
 * session resolves, and a visitor without one goes to the login page.
 */
export function AdminShell(props: ParentProps) {
	const { t } = useLanguage();
	const navigate = useNavigate();
	const location = useLocation();
	const [admin, setAdmin] = createSignal<AdminSession | null>(null);
	const [failure, setFailure] = createSignal<string | null>(null);
	const [menuOpen, setMenuOpen] = createSignal(false);

	onMount(() => {
		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});
		api.session
			.get()
			.then((session) => {
				if (cancelled) return;
				if (session) setAdmin(session);
				else
					navigate(
						loginHref(window.location.pathname + window.location.search),
						{ replace: true },
					);
			})
			.catch((error: unknown) => {
				if (!cancelled) setFailure(errorMessage(error, t));
			});
	});

	createEffect(
		on(
			() => location.pathname,
			() => setMenuOpen(false),
			{ defer: true },
		),
	);

	async function signOut() {
		try {
			await api.session.signOut();
		} finally {
			navigate(LOGIN_PATH, { replace: true });
		}
	}

	// A sub admin has no business on the master pages, even by typing the URL.
	createEffect(() => {
		const session = admin();
		if (session && !canOpen(session.role, location.pathname))
			navigate(SUB_HOME, { replace: true });
	});

	const nav = (): JSX.Element => (
		<nav class="flex flex-col gap-0.5">
			<For
				each={NAV.filter(
					(item) => !item.masterOnly || admin()?.role === "master",
				)}
			>
				{(item) => (
					<A
						href={item.href}
						end={item.href === "/"}
						class={cn(
							"flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
							isActive(location.pathname, item.href)
								? "bg-blue-50 text-blue-700"
								: "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900",
						)}
					>
						<Dynamic component={item.icon} class="h-4 w-4 shrink-0" />
						{t(item.label)}
					</A>
				)}
			</For>
		</nav>
	);

	return (
		<Show
			when={admin()}
			fallback={
				<div class="flex h-dvh items-center justify-center text-sm text-neutral-500">
					{failure()
						? t("error.cannotReach", { message: failure() })
						: t("common.loading")}
				</div>
			}
		>
			{(session) => (
				<SessionContext.Provider value={session()}>
					<div class="flex min-h-dvh">
						<aside
							class={cn(
								"fixed inset-y-0 start-0 z-40 flex w-60 flex-col border-e border-neutral-200 bg-white px-3 py-4 transition-transform md:translate-x-0 md:rtl:translate-x-0",
								menuOpen()
									? "translate-x-0"
									: "-translate-x-full rtl:translate-x-full",
							)}
						>
							<div class="mb-6 flex items-center justify-between px-3">
								<A href="/" class="text-base font-semibold text-neutral-900">
									cPOD Mail <span class="text-blue-600">Admin</span>
								</A>
								<button
									type="button"
									class="rounded p-1 text-neutral-500 md:hidden"
									onClick={() => setMenuOpen(false)}
									aria-label={t("nav.closeMenu")}
								>
									<X class="h-4 w-4" />
								</button>
							</div>
							{nav()}
							<div class="mt-auto space-y-3 border-t border-neutral-100 px-3 pt-4">
								<LanguageSelect class="w-full" />
								<div>
									<p class="text-xs text-neutral-500">{t("nav.signedInAs")}</p>
									<p class="truncate text-sm font-medium text-neutral-900">
										{session().username}
									</p>
									<p class="text-xs text-neutral-500">
										{session().role === "master"
											? t("admins.role.master")
											: t("admins.role.sub")}
									</p>
								</div>
								<Button
									variant="ghost"
									size="sm"
									class="-ms-3"
									onClick={() => void signOut()}
								>
									<LogOut class="h-4 w-4" />
									{t("nav.signOut")}
								</Button>
							</div>
						</aside>
						<Show when={menuOpen()}>
							<button
								type="button"
								aria-label={t("nav.closeMenu")}
								class="fixed inset-0 z-30 bg-black/20 md:hidden"
								onClick={() => setMenuOpen(false)}
							/>
						</Show>
						<div class="flex min-w-0 flex-1 flex-col md:ps-60">
							<header class="sticky top-0 z-20 flex h-14 items-center border-b border-neutral-200 bg-white/90 px-4 backdrop-blur md:hidden">
								<button
									type="button"
									class="rounded p-1.5 text-neutral-600"
									onClick={() => setMenuOpen(true)}
									aria-label={t("nav.openMenu")}
								>
									<Menu class="h-5 w-5" />
								</button>
								<span class="ms-3 text-sm font-semibold">{t("app.name")}</span>
							</header>
							<main class="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8">
								<Show when={canOpen(session().role, location.pathname)}>
									{props.children}
								</Show>
							</main>
						</div>
					</div>
				</SessionContext.Provider>
			)}
		</Show>
	);
}
