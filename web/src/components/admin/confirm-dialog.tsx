import { createEffect, createSignal, type JSX, on, Show } from "solid-js";
import { ErrorNotice } from "@/components/admin/page";
import { Button } from "@/components/admin/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@/components/admin/ui/dialog";
import { Input } from "@/components/admin/ui/input";
import { Label } from "@/components/admin/ui/label";
import { useLanguage } from "@/components/language-provider";
import { errorMessage } from "@/lib/admin/client";

/**
 * Asks before a change that cannot be undone. With `confirmText`, the admin
 * must type it (a domain name, an address) to enable the button.
 */
export function ConfirmDialog(props: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description: JSX.Element;
	confirmLabel: string;
	confirmText?: string;
	destructive?: boolean;
	onConfirm: () => Promise<void>;
}) {
	const { t } = useLanguage();
	const [typed, setTyped] = createSignal("");
	const [busy, setBusy] = createSignal(false);
	const [error, setError] = createSignal<string | null>(null);

	createEffect(
		on(
			() => props.open,
			(open) => {
				if (open) {
					setTyped("");
					setError(null);
				}
			},
		),
	);

	const ready = () =>
		!props.confirmText ||
		typed().trim().toLowerCase() === props.confirmText.toLowerCase();

	async function confirm() {
		setBusy(true);
		setError(null);
		try {
			await props.onConfirm();
			props.onOpenChange(false);
		} catch (err) {
			setError(errorMessage(err, t));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={props.open} onOpenChange={props.onOpenChange}>
			<DialogContent>
				<DialogTitle>{props.title}</DialogTitle>
				<DialogDescription>{props.description}</DialogDescription>
				<Show when={props.confirmText}>
					<div class="mt-4 space-y-1.5">
						<Label for="confirm-text">
							{t("admin.confirm.typeToConfirm", { text: props.confirmText })}
						</Label>
						<Input
							id="confirm-text"
							autocomplete="off"
							value={typed()}
							onInput={(event) => setTyped(event.currentTarget.value)}
						/>
					</div>
				</Show>
				<ErrorNotice message={error()} class="mt-4 mb-0" />
				<DialogFooter>
					<Button variant="outline" onClick={() => props.onOpenChange(false)}>
						{t("admin.common.cancel")}
					</Button>
					<Button
						variant={props.destructive === false ? "default" : "destructive"}
						disabled={!ready() || busy()}
						onClick={() => void confirm()}
					>
						{busy() ? t("admin.common.working") : props.confirmLabel}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
