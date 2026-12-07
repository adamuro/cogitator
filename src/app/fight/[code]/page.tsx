import { BattleSimulator } from "@/components/battle";
import type { Metadata } from "next";

export const metadata: Metadata = {
	// A shared fight is the app with another fight in it, so search engines should credit the app.
	alternates: { canonical: "/" },
};

/** Opens a fight that someone shared a link to. */
export default async function SharedFight({
	params,
}: {
	params: Promise<{ code: string }>;
}) {
	const { code } = await params;
	return <BattleSimulator shared={code} />;
}
