import { MetaProvider, Title } from "@solidjs/meta";
import { Router } from "@solidjs/router";
import { FileRoutes } from "@solidjs/start/router";
import { Suspense } from "solid-js";
import { LanguageProvider } from "@/components/language-provider";
import { Providers } from "@/components/providers";
import "./app.css";

export default function App() {
	return (
		<Router
			root={(props) => (
				<MetaProvider>
					<Title>cPOD Mail</Title>
					<LanguageProvider>
						<Providers>
							<Suspense>{props.children}</Suspense>
						</Providers>
					</LanguageProvider>
				</MetaProvider>
			)}
		>
			<FileRoutes />
		</Router>
	);
}
