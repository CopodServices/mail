import clsx from "clsx";
import { type JSX, Suspense } from "solid-js";
import { ComposeProvider } from "@/components/compose/compose-context";
import { FloatingComposer } from "@/components/compose/floating-composer";
import { DashboardNav } from "@/components/dashboard-nav";
import { DocumentTitle } from "@/components/document-title";
import { MailSearchProvider } from "@/components/mail-search/mail-search-context";
import { MailSearchInput } from "@/components/mail-search/mail-search-input";
import { MailboxProvider } from "@/components/mailbox-provider";
import { MailboxSelector } from "@/components/mailbox-selector";
import { SessionGuard } from "@/components/session-guard";
import { ShortcutsProvider } from "@/components/shortcuts";
import { MobileMenuButton, SidebarAside } from "@/components/sidebar-aside";
import { SidebarResizeBoundary } from "@/components/sidebar-resize-boundary";
import { SidebarProvider } from "@/components/sidebar-state";
import { StorageWarning } from "@/components/storage-warning";

/**
 * The signed-in frame shared by the mail folders and the settings pages: the
 * sidebar, the search and mailbox header, and the floating composer. Settings
 * pages sit on the tinted background directly on desktop instead of a white sheet.
 */
export function DashboardShell(props: {
	children: JSX.Element;
	flush?: boolean;
}) {
	return (
		<SessionGuard>
			<SidebarProvider mobileOverlay>
				<MailboxProvider>
					<ComposeProvider>
						<MailSearchProvider>
							<ShortcutsProvider>
								<div
									class="grid h-dvh grid-cols-[minmax(0,1fr)] overflow-hidden bg-[#f6f8fc] transition-[grid-template-columns] md:grid-cols-[var(--sidebar-width)_minmax(0,1fr)]"
									style={{
										"transition-duration": "var(--sidebar-transition-duration)",
									}}
								>
									<SidebarAside>
										<div class="h-full">
											<Suspense fallback={null}>
												<DashboardNav />
											</Suspense>
										</div>
										<SidebarResizeBoundary />
									</SidebarAside>
									<div class="flex min-h-0 min-w-0 flex-col">
										<header class="flex h-16 w-full shrink-0 items-center gap-3 pr-4 text-sm">
											<MobileMenuButton class="ml-2" />
											<MailSearchInput />
											<MailboxSelector />
										</header>
										<StorageWarning />
										<div class="flex min-h-0 min-w-0 flex-1 overflow-hidden">
											<main
												class={clsx(
													"min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain scrollbar-gutter-stable",
													props.flush
														? "page-flush max-md:rounded-t-3xl max-md:bg-white"
														: "rounded-t-3xl bg-white",
												)}
											>
												<Suspense fallback={null}>{props.children}</Suspense>
											</main>
										</div>
									</div>
									<FloatingComposer />
									<DocumentTitle />
								</div>
							</ShortcutsProvider>
						</MailSearchProvider>
					</ComposeProvider>
				</MailboxProvider>
			</SidebarProvider>
		</SessionGuard>
	);
}
