import { A, useLocation, useNavigate } from "@solidjs/router";
import {
	Activity,
	Globe,
	Inbox,
	KeyRound,
	LayoutDashboard,
	LogOut,
	MailOpen,
	Menu,
	ScrollText,
	ShieldAlert,
	ShieldCheck,
	UserRound,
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
import { LanguageSelect } from "@/components/admin/language-select";
import { Button } from "@/components/admin/ui/button";
import { useLanguage } from "@/components/language-provider";
import { can } from "@/lib/admin/access";
import { api, errorMessage } from "@/lib/admin/client";
import { ADMIN_HOME, loginHref } from "@/lib/admin/session";
import type { AdminSession } from "@/lib/admin/types";
import type { TranslationKey } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";

const NAV: {
	href: string;
	label: TranslationKey;
	icon: typeof Globe;
	/** The permission that opens the page (held for any domain). */
	needs: string;
}[] = [
	{
		href: "/admin",
		label: "admin.nav.overview",
		icon: LayoutDashboard,
		needs: "stats.read",
	},
	{
		href: "/admin/domains",
		label: "admin.nav.domains",
		icon: Globe,
		needs: "domains.read",
	},
	{
		href: "/admin/mailboxes",
		label: "admin.nav.mailboxes",
		icon: Inbox,
		needs: "mailboxes.read",
	},
	{
		href: "/admin/queue",
		label: "admin.nav.queue",
		icon: Activity,
		needs: "queue.read",
	},
	{
		href: "/admin/spam",
		label: "admin.nav.spam",
		icon: ShieldAlert,
		needs: "spam.read",
	},
	{
		href: "/admin/audit",
		label: "admin.nav.audit",
		icon: ScrollText,
		needs: "audit.read",
	},
	{
		href: "/admin/roles",
		label: "admin.nav.roles",
		icon: ShieldCheck,
		needs: "roles.manage",
	},
	{
		href: "/admin/users",
		label: "admin.nav.users",
		icon: UserRound,
		needs: "users.manage",
	},
	{
		href: "/admin/admins",
		label: "admin.nav.admins",
		icon: Users,
		needs: "admins.manage",
	},
	{
		href: "/admin/api-keys",
		label: "admin.nav.apiKeys",
		icon: KeyRound,
		needs: "apikeys.manage",
	},
];

/** The pages this admin may open. */
export function allowedNav(session: AdminSession) {
	return NAV.filter((item) => can(session, item.needs));
}

/** Where an admin lands: the first page they may open. */
export function homeFor(session: AdminSession): string {
	return allowedNav(session)[0]?.href ?? ADMIN_HOME;
}

/** Whether the admin may open a path (a menu entry hidden is also a URL refused). */
export function canOpen(session: AdminSession, pathname: string): boolean {
	const path = pathname.replace(/\/+$/, "") || "/";
	const match = NAV.filter((item) => isActive(path, item.href)).sort(
		(a, b) => b.href.length - a.href.length,
	)[0];
	return match ? can(session, match.needs) : true;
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
	return href === "/admin"
		? path === "/admin"
		: path === href || path.startsWith(`${href}/`);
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
	const [forbidden, setForbidden] = createSignal(false);
	const [failure, setFailure] = createSignal<string | null>(null);
	const [menuOpen, setMenuOpen] = createSignal(false);

	onMount(() => {
		let cancelled = false;
		onCleanup(() => {
			cancelled = true;
		});
		api.session
			.get()
			.then((state) => {
				if (cancelled) return;
				if (state.kind === "admin") setAdmin(state.session);
				else if (state.kind === "forbidden") setForbidden(true);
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
			navigate("/login", { replace: true });
		}
	}

	// A page the admin has no permission for is closed even by typing the URL.
	createEffect(() => {
		const session = admin();
		if (session && !canOpen(session, location.pathname))
			navigate(homeFor(session), { replace: true });
	});

	const nav = (): JSX.Element => (
		<nav class="flex flex-col gap-0.5">
			<For each={admin() ? allowedNav(admin() as AdminSession) : []}>
				{(item) => (
					<A
						href={item.href}
						end={item.href === "/admin"}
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
			when={!forbidden()}
			fallback={
				<div class="flex h-dvh flex-col items-center justify-center gap-3 px-6 text-center">
					<p class="text-5xl font-semibold text-neutral-900">403</p>
					<p class="text-sm text-neutral-600">{t("admin.forbidden.body")}</p>
					<A
						href="/inbox"
						class="text-sm font-medium text-blue-700 hover:underline"
					>
						{t("admin.forbidden.back")}
					</A>
					<button
						type="button"
						class="text-xs text-neutral-500 hover:underline"
						onClick={() => void signOut()}
					>
						{t("admin.nav.signOut")}
					</button>
				</div>
			}
		>
			<Show
				when={admin()}
				fallback={
					<div class="flex h-dvh items-center justify-center text-sm text-neutral-500">
						{failure()
							? t("admin.error.cannotReach", { message: failure() })
							: t("admin.common.loading")}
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
									<A
										href="/admin"
										class="text-base font-semibold text-neutral-900"
									>
										cPOD Mail <span class="text-blue-600">Admin</span>
									</A>
									<button
										type="button"
										class="rounded p-1 text-neutral-500 md:hidden"
										onClick={() => setMenuOpen(false)}
										aria-label={t("admin.nav.closeMenu")}
									>
										<X class="h-4 w-4" />
									</button>
								</div>
								{nav()}
								<div class="mt-auto space-y-3 border-t border-neutral-100 px-3 pt-4">
									<LanguageSelect class="w-full" />
									<div>
										<p class="text-xs text-neutral-500">
											{t("admin.nav.signedInAs")}
										</p>
										<p class="truncate text-sm font-medium text-neutral-900">
											{session().actor}
										</p>
										<p class="text-xs text-neutral-500">
											{session().isMaster
												? t("admin.admins.role.master")
												: t("admin.admins.role.sub")}
										</p>
										<Show when={session().hasMailbox}>
											<A
												href="/inbox"
												class="mt-1 inline-flex items-center gap-1 text-xs text-blue-700 hover:underline"
											>
												<MailOpen class="h-3 w-3" />
												{t("admin.nav.backToMail")}
											</A>
										</Show>
									</div>
									<Button
										variant="ghost"
										size="sm"
										class="-ms-3"
										onClick={() => void signOut()}
									>
										<LogOut class="h-4 w-4" />
										{t("admin.nav.signOut")}
									</Button>
								</div>
							</aside>
							<Show when={menuOpen()}>
								<button
									type="button"
									aria-label={t("admin.nav.closeMenu")}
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
										aria-label={t("admin.nav.openMenu")}
									>
										<Menu class="h-5 w-5" />
									</button>
									<span class="ms-3 text-sm font-semibold">
										{t("admin.app.name")}
									</span>
								</header>
								<main class="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8">
									<Show when={canOpen(session(), location.pathname)}>
										{props.children}
									</Show>
								</main>
							</div>
						</div>
					</SessionContext.Provider>
				)}
			</Show>
		</Show>
	);
}
