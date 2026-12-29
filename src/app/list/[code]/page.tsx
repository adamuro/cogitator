import type { Metadata } from "next";
import { BattleSimulator } from "@/components/battle";
import { describeSharedList } from "@/lists/preview";
import { openSharedList } from "@/server/shared-list";
import { getProviders } from "@/server/sign-in";

interface SharedListProps {
	params: Promise<{ code: string }>;
}

/** Reading a list is quick, so a link that takes longer is given up on. */
export const maxDuration = 10;

/** Like the page of a fight, that of each list is kept after its first visit, until the next deployment. */
export function generateStaticParams(): { code: string }[] {
	return [];
}

/** Link previews show what the list is called and which units it has. */
export async function generateMetadata({
	params,
}: SharedListProps): Promise<Metadata> {
	const shared = await openSharedList((await params).code);
	return {
		...(shared && {
			title: `${shared.name || "Army list"} – Cogitator`,
			description: describeSharedList(shared.list),
		}),
		// A shared list is the app with another list in it, so search engines should credit the app.
		alternates: { canonical: "/" },
	};
}

/** Opens an army list that someone shared a link to, which the app reads itself once it has the units. */
export default async function SharedListPage({ params }: SharedListProps) {
	const { code } = await params;
	return (
		<BattleSimulator link={{ kind: "list", code }} providers={getProviders()} />
	);
}
