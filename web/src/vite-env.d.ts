/// <reference types="vite/client" />

declare global {
	interface ImportMetaEnv {
		readonly VITE_MAIL_API_URL?: string;
		readonly VITE_SOURCE_URL?: string;
	}
}

declare module "solid-js" {
	namespace JSX {
		interface ExplicitProperties {
			inert: boolean;
		}
	}
}

export {};
