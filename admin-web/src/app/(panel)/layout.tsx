import { AdminShell } from "@/components/admin-shell";

export default function PanelLayout({
	children,
}: Readonly<{ children: React.ReactNode }>) {
	return <AdminShell>{children}</AdminShell>;
}
