import type { ParentProps } from "solid-js";
import { DashboardShell } from "@/components/dashboard-shell";

export default function DashboardLayout(props: ParentProps) {
	return <DashboardShell>{props.children}</DashboardShell>;
}
