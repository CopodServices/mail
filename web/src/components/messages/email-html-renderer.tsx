import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { useLanguage } from "@/components/language-provider";
import { collapseQuotedEmailHtml } from "@/components/messages/message-detail/quote-collapse-utils";
import { prepareEmailHtml } from "@/lib/email/html";

const BASE_STYLE = `
:host { display:block; min-width:0; isolation:isolate; contain:paint; }
.email-quote-toggle { margin-top:1.4em; }
.email-quote-toggle > summary { cursor:pointer; list-style:none; width:26px; border-radius:20px; background:#ececec; text-align:center; }
.email-quote-toggle > summary::-webkit-details-marker { display:none; }
.email-quote-toggle > summary::before { content:'•••'; }
.email-quote-content { display:flow-root; }
video, audio { max-width:100%; }
`;

export function EmailHtmlRenderer(props: {
	html: string;
	class?: string;
	preserveLeadingQuote?: boolean;
}) {
	const { t } = useLanguage();
	let host: HTMLDivElement | undefined;
	const [allowedSource, setAllowedSource] = createSignal<string | null>(null);
	const [hasRemote, setHasRemote] = createSignal(false);
	const allowRemote = () => allowedSource() === props.html;

	createEffect(() => {
		const html = props.html;
		const remote = allowRemote();
		const preserveLeadingQuote = props.preserveLeadingQuote ?? false;
		if (!host) return;
		host.dir = document.documentElement.dir || "ltr";
		const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
		const prepared = prepareEmailHtml(html, {
			reader: true,
			allowRemote: remote,
		});
		setHasRemote(prepared.hasRemote);
		const base = document.createElement("style");
		base.textContent = `${BASE_STYLE}\n${prepared.rootTag} { display:block; font:14px/1.5 Arial,sans-serif; color:#202124; background:#fff; color-scheme:light; }\n${prepared.bodyTag} { display:block; }`;
		const content = document.createElement("template");
		content.innerHTML =
			collapseQuotedEmailHtml(prepared.html, preserveLeadingQuote) ?? "";
		root.replaceChildren(base, content.content);
		const mailBody = root.querySelector(prepared.bodyTag);
		// An LTR scroller cannot reach left-side overflow from an RTL email.
		if (mailBody) host.dir = window.getComputedStyle(mailBody).direction;
		// Document fragment navigation does not automatically find IDs inside a shadow tree.
		const navigate = (event: Event) => {
			const target = event.target as Element | null;
			const anchor = target?.closest("a[href]");
			const href = anchor?.getAttribute("href");
			if (!href?.startsWith("#")) return;
			event.preventDefault();
			try {
				const id = decodeURIComponent(href.slice(1));
				const destination =
					root.getElementById(id) ??
					Array.from(root.querySelectorAll("a[name]")).find(
						(node) => node.getAttribute("name") === id,
					);
				destination?.scrollIntoView({ block: "start" });
			} catch {
				/* Ignore malformed fragments. */
			}
		};
		root.addEventListener("click", navigate);
		onCleanup(() => root.removeEventListener("click", navigate));
	});

	return (
		<div class={`min-w-0 max-w-full ${props.class ?? ""}`}>
			<Show when={hasRemote()}>
				<div class="mb-2 flex justify-end">
					<button
						type="button"
						aria-pressed={allowRemote()}
						class="rounded px-2 py-1 text-xs text-blue-600 hover:bg-blue-50"
						onClick={() => setAllowedSource(allowRemote() ? null : props.html)}
					>
						{allowRemote()
							? t("message.blockRemote")
							: t("message.allowRemote")}
					</button>
				</div>
			</Show>
			<div class="max-w-full overflow-x-auto" ref={host} />
		</div>
	);
}
