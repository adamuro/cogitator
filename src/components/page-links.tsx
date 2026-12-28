import Link from "next/link";
import { TEXT_LINK } from "@/components/ui/text-link";
import { TARGETS_PATH } from "@/targets/page";

interface LegalLinksProps {
	/** Opens them in a tab of their own, for players in the middle of something. */
	isNewTab?: boolean;
}

/** The pages of small print, which the account menu and the ends of pages link to. */
export function LegalLinks({ isNewTab = false }: LegalLinksProps) {
	const target = isNewTab ? "_blank" : undefined;
	return (
		<div className="flex gap-x-4">
			<Link href="/terms" target={target} className={TEXT_LINK}>
				Terms
			</Link>
			<Link href="/privacy" target={target} className={TEXT_LINK}>
				Privacy
			</Link>
		</div>
	);
}

/** The pages next to the app, which the ends of pages link to, in lines that are high enough for fingers. */
export function PageLinks() {
	return (
		<div className="flex flex-wrap gap-x-4">
			<Link href="/how-it-works" className={TEXT_LINK}>
				How it works
			</Link>
			<Link href={TARGETS_PATH} className={TEXT_LINK}>
				Best units
			</Link>
			<Link href="/changelog" className={TEXT_LINK}>
				What's new
			</Link>
			<LegalLinks />
		</div>
	);
}
