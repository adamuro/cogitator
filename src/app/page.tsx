import { BattleSimulator } from "@/components/battle";
import { SITE_DESCRIPTION, SITE_URL } from "@/lib/site";
import { getProviders } from "@/server/sign-in";

/** Tells search engines that the site is called Cogitator, and that it's a free app. */
const STRUCTURED_DATA = {
	"@context": "https://schema.org",
	"@graph": [
		{ "@type": "WebSite", name: "Cogitator", url: `${SITE_URL}/` },
		{
			"@type": "WebApplication",
			name: "Cogitator",
			url: `${SITE_URL}/`,
			description: SITE_DESCRIPTION,
			applicationCategory: "UtilitiesApplication",
			operatingSystem: "Any",
			offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
		},
	],
};

export default function Home() {
	return (
		<>
			<script
				type="application/ld+json"
				// biome-ignore lint/security/noDangerouslySetInnerHtml: our own data, with "<" escaped
				dangerouslySetInnerHTML={{
					__html: JSON.stringify(STRUCTURED_DATA).replace(/</g, "\\u003c"),
				}}
			/>
			<BattleSimulator providers={getProviders()} />
		</>
	);
}
