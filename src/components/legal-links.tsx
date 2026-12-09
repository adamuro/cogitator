import { TEXT_LINK } from "@/components/ui/text-link";
import Link from "next/link";

interface LegalLinksProps {
	/** Opens them in a tab of their own, for players in the middle of something. */
	isNewTab?: boolean;
}

/** The pages of small print, which the ends of pages and the account menu link to. */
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
