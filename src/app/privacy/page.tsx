import type { Metadata } from "next";
import { ContactEmail, TextPage, TextSection } from "@/components/text-page";
import { TEXT_LINK } from "@/components/ui/text-link";
import { MAX_BROWSER_FIGHTS, MAX_SAVED_FIGHTS } from "@/lib/saved-fights";
import { SIGNED_IN_DAYS } from "@/lib/sign-in";
import { SITE_OWNER } from "@/lib/site";
import { MAX_LISTS } from "@/lists/stored";

export const metadata: Metadata = {
	title: "Privacy – Cogitator",
	description: "What Cogitator keeps about you, why, and how to delete it.",
};

/** What the app keeps about players, in the plain words of the app. It has to change when what the app keeps does. */
export default function Privacy() {
	return (
		<TextPage title="Privacy" updated="2026-12-30">
			<p className="mt-6">
				Cogitator is a free damage calculator for Warhammer 40,000, run by{" "}
				{SITE_OWNER}, who is responsible for what it keeps about you. This page
				says what that is, why, and how to delete it.
			</p>

			<TextSection title="Without an account">
				<p>
					You can use Cogitator without an account. Your browser then remembers
					the fight that you left open, the units that you used last, which
					panels you folded, whether you switched between light and dark, and
					what you saved: up to {MAX_BROWSER_FIGHTS} fights,{" "}
					{MAX_BROWSER_FIGHTS} attackers and {MAX_BROWSER_FIGHTS} defenders. All
					of that stays on your device, and clearing the site's data in your
					browser deletes it.
				</p>
				<p>
					The army lists that you import stay in your browser too, up to{" "}
					{MAX_LISTS}. A list that you open with a link is only there until you
					close the page, unless you add it to yours. A Yellowscribe code goes
					to Yellowscribe through Cogitator's server, which passes the list on
					to you and keeps nothing.
				</p>
				<p>
					Safari, and every browser on iPhones and iPads, may delete what a site
					keeps on your device once you haven't visited it for 7 days. What you
					save in the app on your home screen stays.
				</p>
				<p>
					A link that you share holds the fight itself, or the army list with
					its name, and nothing about you. Anyone with the link can open it.
					Once someone does, Cogitator's server keeps the page that it opens for
					a while, so that it's there faster.
				</p>
			</TextSection>

			<TextSection title="With an account">
				<p>
					Signing in with Google or Discord keeps up to {MAX_SAVED_FIGHTS}{" "}
					fights, {MAX_SAVED_FIGHTS} attackers, {MAX_SAVED_FIGHTS} defenders and{" "}
					{MAX_LISTS} army lists in your account, on any device. Those in your
					browser move there when you sign in. For that, Cogitator keeps:
				</p>
				<ul className="list-disc space-y-2 pl-5">
					<li>
						your name, email address and picture, and the ID of your Google or
						Discord account
					</li>
					<li>
						the fights, attackers and defenders that you save, and their names
					</li>
					<li>
						the army lists that you import, with their names, units and wargear
					</li>
					<li>
						when you signed in on each browser, which browser it is, and its IP
						address
					</li>
					<li>
						the tokens that Google or Discord send to sign you in, encrypted
						where they give access
					</li>
				</ul>
				<p>
					Cogitator keeps them because you asked for an account, and the
					sign-ins also to keep it safe. The tokens only reach your name, email
					address and picture, and it doesn't use them. It never sees your
					password, and your picture is shown straight from Google or Discord.
				</p>
				<p>
					While you're signed in, your browser also keeps your name, email
					address and picture, and a copy of what's in your account, so that
					Cogitator can show them without a connection. Signing out deletes them
					from it. A list that you import while your account can't be reached
					waits in your browser until it can.
				</p>
			</TextSection>

			<TextSection title="Cookies">
				<p>
					Cogitator only uses cookies to keep you signed in. There are no ads,
					no analytics and no tracking, and your data is never sold.
				</p>
			</TextSection>

			<TextSection title="Who else handles it">
				<ul className="list-disc space-y-2 pl-5">
					<li>
						Vercel hosts the site, and keeps logs of requests, with IP
						addresses, for a short time.
					</li>
					<li>Neon stores the database.</li>
					<li>
						Google and Discord sign you in, under their own privacy policies:{" "}
						<a
							href="https://policies.google.com/privacy"
							target="_blank"
							rel="noreferrer"
							className={TEXT_LINK}
						>
							Google
						</a>
						,{" "}
						<a
							href="https://discord.com/privacy"
							target="_blank"
							rel="noreferrer"
							className={TEXT_LINK}
						>
							Discord
						</a>
						.
					</li>
				</ul>
				<p>
					Vercel and Neon only handle your data for Cogitator, and may do so
					outside your country, including in the United States.
				</p>
			</TextSection>

			<TextSection title="How long it's kept">
				<p>
					Your account and what's in it stay until you delete them. You stay
					signed in until you sign out, or for {SIGNED_IN_DAYS} days after your
					last visit. Signing out deletes that sign-in, with its IP address. One
					that has run out is deleted the next time that a player signs in.
				</p>
			</TextSection>

			<TextSection title="Your rights">
				<p>
					<span className="font-medium text-foreground">Delete account</span>,
					in the account menu, deletes your account and everything saved in it
					straight away. You can also write to <ContactEmail /> to get a copy of
					what Cogitator keeps about you, or to have it corrected or deleted.
				</p>
				<p>
					In the EU or the UK, you can also complain to your data protection
					authority.
				</p>
			</TextSection>

			<TextSection title="Changes">
				<p>
					When this page changes, so does the date at the top. Questions go to{" "}
					<ContactEmail />.
				</p>
			</TextSection>
		</TextPage>
	);
}
