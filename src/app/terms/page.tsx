import { ContactEmail, LegalPage, LegalSection } from "@/components/legal-page";
import { TEXT_LINK } from "@/components/ui/text-link";
import { SITE_OWNER } from "@/lib/site";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
	title: "Terms of use – Cogitator",
	description:
		"The terms of using Cogitator, a free and unofficial Warhammer 40,000 damage calculator.",
};

/** What players agree to by using the app, in its plain words. */
export default function Terms() {
	return (
		<LegalPage title="Terms of use" updated="2026-12-09">
			<p className="mt-6">
				Cogitator is a free damage calculator for Warhammer 40,000, run by{" "}
				{SITE_OWNER}. By using it, you accept these terms.
			</p>

			<LegalSection title="A fan project">
				<p>
					Cogitator is unofficial, and isn't made or endorsed by Games Workshop.
					Warhammer 40,000, and the names and rules of its armies and units,
					belong to Games Workshop. The unit data comes from{" "}
					<a
						href="https://wahapedia.ru"
						target="_blank"
						rel="noreferrer"
						className={TEXT_LINK}
					>
						Wahapedia
					</a>
					.
				</p>
			</LegalSection>

			<LegalSection title="The results are a guide">
				<p>
					Cogitator plays out each fight thousands of times, by the rules as it
					reads them. Its data, or its reading of a rule, can be wrong or out of
					date. At the table, the rules and your opponent have the last word.
				</p>
			</LegalSection>

			<LegalSection title="Your account">
				<p>
					You don't need an account to use Cogitator. If you sign in, the
					account is for you alone, and you can delete it at any time with{" "}
					<span className="font-medium text-foreground">Delete account</span>,
					in the account menu. What Cogitator keeps about you is on the{" "}
					<Link href="/privacy" className={TEXT_LINK}>
						privacy page
					</Link>
					.
				</p>
			</LegalSection>

			<LegalSection title="Fair use">
				<p>
					Don't try to break or overload Cogitator, or to get into other
					players' accounts, and don't use it for anything illegal. Accounts
					that do can be closed.
				</p>
			</LegalSection>

			<LegalSection title="No guarantees">
				<p>
					Cogitator comes as it is. It can have mistakes, change, be down or
					stop for good, and saved fights could be lost. As far as the law
					allows, {SITE_OWNER} isn't liable for any loss that comes from using
					it.
				</p>
			</LegalSection>

			<LegalSection title="Changes">
				<p>
					When these terms change, so does the date at the top, and using
					Cogitator after that means that you accept them. Questions go to{" "}
					<ContactEmail />.
				</p>
			</LegalSection>
		</LegalPage>
	);
}
