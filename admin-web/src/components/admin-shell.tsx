"use client";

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
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";
import { LOGIN_PATH, loginHref } from "@/lib/api/session";
import type { AdminSession } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const NAV = [
	{ href: "/", label: "Overview", icon: LayoutDashboard },
	{ href: "/domains/", label: "Domains", icon: Globe },
	{ href: "/mailboxes/", label: "Mailboxes", icon: Inbox },
	{ href: "/queue/", label: "Outbound queue", icon: Activity },
	{ href: "/spam/", label: "Spam filter", icon: ShieldAlert },
	{ href: "/audit/", label: "Audit log", icon: ScrollText },
	{ href: "/admins/", label: "Admins", icon: Users },
] as const;

const SessionContext = createContext<AdminSession | null>(null);

/** The signed-in admin; only valid under AdminShell. */
export function useAdmin(): AdminSession {
	const admin = useContext(SessionContext);
	if (!admin) throw new Error("useAdmin must be used inside AdminShell");
	return admin;
}

function isActive(pathname: string, href: string): boolean {
	if (href === "/") return pathname === "/";
	return pathname.startsWith(href.replace(/\/$/, ""));
}

/**
 * The panel chrome and its session gate. A static export has no server
 * middleware, so the check runs in the browser: nothing renders until the
 * session resolves, and a visitor without one goes to the login page.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
	const router = useRouter();
	const pathname = usePathname();
	const [admin, setAdmin] = useState<AdminSession | null>(null);
	const [failure, setFailure] = useState<string | null>(null);
	const [menuOpen, setMenuOpen] = useState(false);

	useEffect(() => {
		let cancelled = false;
		api.session
			.get()
			.then((session) => {
				if (cancelled) return;
				if (session) setAdmin(session);
				else
					router.replace(
						loginHref(window.location.pathname + window.location.search),
					);
			})
			.catch((error: Error) => {
				if (!cancelled) setFailure(error.message);
			});
		return () => {
			cancelled = true;
		};
	}, [router]);

	useEffect(() => {
		setMenuOpen(false);
	}, [pathname]);

	async function signOut() {
		try {
			await api.session.signOut();
		} finally {
			router.replace(LOGIN_PATH);
		}
	}

	if (!admin) {
		return (
			<div className="flex h-dvh items-center justify-center text-sm text-neutral-500">
				{failure ? `Cannot reach the admin API: ${failure}` : "Loading…"}
			</div>
		);
	}

	const nav = (
		<nav className="flex flex-col gap-0.5">
			{NAV.map(({ href, label, icon: Icon }) => (
				<Link
					key={href}
					href={href}
					className={cn(
						"flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
						isActive(pathname, href)
							? "bg-blue-50 text-blue-700"
							: "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900",
					)}
				>
					<Icon className="h-4 w-4 shrink-0" />
					{label}
				</Link>
			))}
		</nav>
	);

	return (
		<SessionContext.Provider value={admin}>
			<div className="flex min-h-dvh">
				<aside
					className={cn(
						"fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-neutral-200 bg-white px-3 py-4 transition-transform md:translate-x-0",
						menuOpen ? "translate-x-0" : "-translate-x-full",
					)}
				>
					<div className="mb-6 flex items-center justify-between px-3">
						<Link href="/" className="text-base font-semibold text-neutral-900">
							cPOD Mail <span className="text-blue-600">Admin</span>
						</Link>
						<button
							type="button"
							className="rounded p-1 text-neutral-500 md:hidden"
							onClick={() => setMenuOpen(false)}
							aria-label="Close menu"
						>
							<X className="h-4 w-4" />
						</button>
					</div>
					{nav}
					<div className="mt-auto border-t border-neutral-100 px-3 pt-4">
						<p className="text-xs text-neutral-500">Signed in as</p>
						<p className="truncate text-sm font-medium text-neutral-900">
							{admin.username}
						</p>
						<Button
							variant="ghost"
							size="sm"
							className="-ml-3 mt-2"
							onClick={() => void signOut()}
						>
							<LogOut className="h-4 w-4" />
							Sign out
						</Button>
					</div>
				</aside>
				{menuOpen ? (
					<button
						type="button"
						aria-label="Close menu"
						className="fixed inset-0 z-30 bg-black/20 md:hidden"
						onClick={() => setMenuOpen(false)}
					/>
				) : null}
				<div className="flex min-w-0 flex-1 flex-col md:pl-60">
					<header className="sticky top-0 z-20 flex h-14 items-center border-b border-neutral-200 bg-white/90 px-4 backdrop-blur md:hidden">
						<button
							type="button"
							className="rounded p-1.5 text-neutral-600"
							onClick={() => setMenuOpen(true)}
							aria-label="Open menu"
						>
							<Menu className="h-5 w-5" />
						</button>
						<span className="ml-3 text-sm font-semibold">cPOD Mail Admin</span>
					</header>
					<main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8">
						{children}
					</main>
				</div>
			</div>
		</SessionContext.Provider>
	);
}
