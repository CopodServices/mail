import { MetaProvider, Title } from "@solidjs/meta";
import { Router } from "@solidjs/router";
import { FileRoutes } from "@solidjs/start/router";
import { Suspense } from "solid-js";
import { LanguageProvider, useLanguage } from "@/components/language-provider";
import "./app.css";

function PageTitle() {
	const { t } = useLanguage();
	return <Title>{t("app.name")}</Title>;
}

export default function App() {
	return (
		<Router
			root={(props) => (
				<MetaProvider>
					<LanguageProvider>
						<PageTitle />
						<Suspense>{props.children}</Suspense>
					</LanguageProvider>
				</MetaProvider>
			)}
		>
			<FileRoutes />
		</Router>
	);
}
