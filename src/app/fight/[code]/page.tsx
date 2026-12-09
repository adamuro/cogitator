import type { Metadata } from "next";
import { describeResult, getMatchup } from "@/battle/preview";
import { BattleSimulator } from "@/components/battle";
import { getFightPreview } from "@/server/fight-preview";
import { getProviders } from "@/server/sign-in";

interface SharedFightProps {
	params: Promise<{ code: string }>;
}

/** Playing out the fight for its preview takes a moment, and a link that takes longer is given up on. */
export const maxDuration = 10;

/** Link previews show who fights whom, and how the fight usually ends. */
export async function generateMetadata({
	params,
}: SharedFightProps): Promise<Metadata> {
	const preview = await getFightPreview((await params).code);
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
	return <BattleSimulator shared={code} providers={getProviders()} />;
}
