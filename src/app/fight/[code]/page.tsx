import type { Metadata } from "next";
import { describeResult, getMatchup, previewFight } from "@/battle/preview";
import { BattleSimulator } from "@/components/battle";
import { openSharedFight } from "@/server/shared-fight";
import { getProviders } from "@/server/sign-in";

interface SharedFightProps {
	params: Promise<{ code: string }>;
}

/** Playing out the fight takes a moment, and a link that takes longer is given up on. */
export const maxDuration = 10;

/**
 * No link is known in advance. With a list of them all the same, Next.js keeps the page of each one after its first
 * visit, until the next deployment, which is also what brings new units. That visit is usually from the app that the
 * link is posted in, for its preview, so that players don't wait for the server.
 */
export function generateStaticParams(): { code: string }[] {
	return [];
}

/** Link previews show who fights whom, and how the fight usually ends. */
export async function generateMetadata({
	params,
}: SharedFightProps): Promise<Metadata> {
	const opened = await openSharedFight((await params).code);
	const preview = opened && previewFight(opened);
	return {
		...(preview && {
			title: `${getMatchup(preview)} – Cogitator`,
			description: describeResult(preview),
		}),
		// A shared fight is the app with another fight in it, so search engines should credit the app.
		alternates: { canonical: "/" },
	};
}

/** Opens a fight that someone shared a link to. */
export default async function SharedFight({ params }: SharedFightProps) {
	const { code } = await params;
	return (
		<BattleSimulator
			link={{ kind: "fight", code }}
			opened={await openSharedFight(code)}
			providers={getProviders()}
		/>
	);
}
