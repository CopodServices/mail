"use client";

import { useEffect, useState } from "react";
import { ErrorNotice } from "@/components/page";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Asks before a change that cannot be undone. With `confirmText`, the admin
 * must type it (a domain name, an address) to enable the button.
 */
export function ConfirmDialog({
	open,
	onOpenChange,
	title,
	description,
	confirmLabel,
	confirmText,
	destructive = true,
	onConfirm,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description: React.ReactNode;
	confirmLabel: string;
	confirmText?: string;
	destructive?: boolean;
	onConfirm: () => Promise<void>;
}) {
	const [typed, setTyped] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (open) {
			setTyped("");
			setError(null);
		}
	}, [open]);

	const ready =
		!confirmText || typed.trim().toLowerCase() === confirmText.toLowerCase();

	async function confirm() {
		setBusy(true);
		setError(null);
		try {
			await onConfirm();
			onOpenChange(false);
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogTitle>{title}</DialogTitle>
				<DialogDescription asChild>
					<div>{description}</div>
				</DialogDescription>
				{confirmText ? (
					<div className="mt-4 space-y-1.5">
						<Label htmlFor="confirm-text">
							Type <span className="font-mono">{confirmText}</span> to confirm
						</Label>
						<Input
							id="confirm-text"
							autoComplete="off"
							value={typed}
							onChange={(event) => setTyped(event.target.value)}
						/>
					</div>
				) : null}
				<ErrorNotice message={error} className="mt-4 mb-0" />
				<DialogFooter>
					<Button variant="outline" onClick={() => onOpenChange(false)}>
						Cancel
					</Button>
					<Button
						variant={destructive ? "destructive" : "default"}
						disabled={!ready || busy}
						onClick={() => void confirm()}
					>
						{busy ? "Working…" : confirmLabel}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
