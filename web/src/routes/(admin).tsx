import type { ParentProps } from "solid-js";
import { AdminShell } from "@/components/admin/admin-shell";

export default function AdminLayout(props: ParentProps) {
	return <AdminShell>{props.children}</AdminShell>;
}
