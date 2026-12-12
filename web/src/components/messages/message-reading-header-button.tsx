import { useNavigate } from "@solidjs/router";
import clsx from "clsx";
import { ArrowLeft, Columns2, X } from "lucide-solid";
import { Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { Tooltip } from "@/components/ui/tooltip";
import { useMessageListVisibility } from "./message-list-visibility";
import type { MessageReadingHeaderButtonProps } from "./message-reading-header-button-types";

export function MessageReadingHeaderButton(
	props: MessageReadingHeaderButtonProps,
) {
	const { t } = useLanguage();
	const navigate = useNavigate();
	const list = useMessageListVisibility();
	const label = () =>
		list.singleColumn
			? t("message.nav.backTo", { folder: list.backLabel })
			: props.assistantVisible
				? null
				: list.visible
					? t("message.nav.hideList")
					: t("message.nav.showList");

	function handleClick() {
		if (list.singleColumn) navigate(list.backHref);
		else list.toggle();
	}

	return (
		<div class="flex shrink-0 items-center gap-1">
			<Tooltip
				label={label()}
				class={list.singleColumn ? "inline-flex" : "hidden lg:inline-flex"}
			>
				<button
					type="button"
					class={clsx(
						!list.singleColumn && props.assistantVisible
							? "opacity-40"
							: !list.singleColumn && !list.visible
								? "opacity-60 hover:opacity-100"
								: "",
						(list.singleColumn || !props.assistantVisible) &&
							"hover:bg-neutral-100 hover:text-neutral-900",
						"relative z-10 shrink-0 rounded-full p-2 text-neutral-600 duration-200",
					)}
					onClick={handleClick}
					disabled={!list.singleColumn && props.assistantVisible}
					aria-label={label() ?? t("message.nav.listUnavailable")}
					aria-pressed={list.singleColumn ? undefined : list.visible}
				>
					<Show when={list.singleColumn} fallback={<Columns2 size={18} />}>
						<ArrowLeft size={18} />
					</Show>
				</button>
			</Tooltip>
			{/* Beside the list the reader can close the message; on its own, the arrow does that. */}
			<Show when={!list.singleColumn}>
				<Tooltip label={t("navigation.close")}>
					<button
						type="button"
						class="shrink-0 rounded-full p-2 text-neutral-600 duration-200 hover:bg-neutral-100 hover:text-neutral-900"
						onClick={() => navigate(list.backHref)}
						aria-label={t("navigation.close")}
					>
						<X size={18} />
					</button>
				</Tooltip>
			</Show>
		</div>
	);
}
