import type { ParentProps } from "solid-js";
import { AdminShell } from "@/components/admin-shell";

export default function PanelLayout(props: ParentProps) {
	return <AdminShell>{props.children}</AdminShell>;
}
