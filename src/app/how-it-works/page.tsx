import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { MAX_ATTACKERS } from "@/battle/attackers";
import { ContactEmail, TextPage, TextSection } from "@/components/text-page";
import { Button } from "@/components/ui/button";
import { TEXT_LINK } from "@/components/ui/text-link";
import { TARGETS_PATH } from "@/targets/page";

export const metadata: Metadata = {
	title: "How it works: Warhammer 40k mathhammer – Cogitator",
	description:
		"What mathhammer is, how Cogitator plays out a Warhammer 40k fight 10,000 times, how to read the result, and which 11th edition rules it includes.",
};

/**
 * What the app does and how far its results can be trusted, for new players and search engines. It has to change when
 * the rules that the app includes do.
 */
export default function HowItWorks() {
	return (
		<TextPage title="How it works">
			<p className="mt-6">
				Cogitator is a free damage calculator for Warhammer 40,000, 11th
				edition. You pick an attacker and a defender, and it plays out the
				attack 10,000 times, roll by roll, to show how it usually ends.
			</p>
			<Button asChild className="mt-6">
				<Link href="/">
					Pick two units
					<ArrowRight />
				</Link>
			</Button>

			<TextSection title="What is mathhammer?">
				<p>
					Mathhammer is working out what your dice will probably do before you
					roll them. The quick way is to multiply the chances: 10 attacks that
					hit on 3+, wound on 4+ and are saved on 5+ get 2.2 wounds through on
					average.
				</p>
				<p>
					But an average hides how much the dice swing. Of those same attacks,
					none gets through about one time in 12, and four or more do about one
					time in six. Cogitator shows you all of those chances, not just the
					2.2.
				</p>
			</TextSection>

			<TextSection title="How a fight is played out">
				<p>
					The weapons of the attacker go one after the other, and each of their
					attacks takes the same steps as at the table:
				</p>
				<ol className="list-decimal space-y-2 pl-5">
					<Step name="Attacks">
						Random numbers of attacks, such as D6, are rolled, and abilities
						such as Blast and Rapid Fire add theirs.
					</Step>
					<Step name="Hit rolls">
						Modifiers, re-rolls, cover and critical hits all count.
					</Step>
					<Step name="Wound rolls">
						The Strength of the weapon against the Toughness of the target.
					</Step>
					<Step name="Saves">
						The defender uses the better of its armour and invulnerable saves.
					</Step>
					<Step name="Damage">
						One model after the other loses its wounds, unless Feel No Pain
						saves them. What an attack does beyond a model's last wound is lost.
					</Step>
				</ol>
				<p>
					Then it starts again with a fresh target, up to 10,000 times. It all
					runs in your browser and usually takes less than a second.
				</p>
			</TextSection>

			<TextSection title="How to read the result">
				<ul className="list-disc space-y-2 pl-5">
					<li>
						<Term>On average</Term> is the mean of all the fights, in models
						slain or in wounds.
					</li>
					<li>
						<Term>Half the time</Term> is the range that the middle half of the
						fights end in. It often tells you more than the average.
					</li>
					<li>
						<Term>Destroyed</Term> is the chance that nothing is left of the
						target.
					</li>
					<li>
						In the chart, each column is the chance of exactly that result, and
						the line is the chance of at least that much.
					</li>
				</ul>
				<p>
					The cards below it show what each weapon does, how many attacks are
					lost at every step, and what's left of the target if the same attack
					happens again and again.
				</p>
			</TextSection>

			<TextSection title="Which rules are included">
				<ul className="list-disc space-y-2 pl-5">
					<li>
						Weapon abilities, such as Lethal Hits, Sustained Hits, Devastating
						Wounds, Anti, Melta, Blast and Twin-linked.
					</li>
					<li>
						The abilities of both units, of the characters that join them, and
						of their wargear.
					</li>
					<li>
						Detachments, enhancements, army rules, and a stratagem for each
						unit.
					</li>
					<li>
						The situation, such as cover, half range, charging, staying still,
						being engaged, and Fire Overwatch.
					</li>
					<li>
						Up to {MAX_ATTACKERS} units that attack the same target one after
						the other, each of them what the ones before have left.
					</li>
				</ul>
				<p>
					Some abilities start switched off, because they depend on something
					that only you know, such as an objective marker, or only work once per
					battle. You can switch them on, and add any other modifier yourself.
				</p>
			</TextSection>

			<TextSection title="What isn't included">
				<ul className="list-disc space-y-2 pl-5">
					<li>The attacks that the target makes in return.</li>
					<li>
						Auras and other abilities of units nearby. You can add what they do
						as a modifier.
					</li>
					<li>Movement, line of sight, objectives and battle-shock.</li>
					<li>
						Some rules that work like no others. Where one of them could change
						the fight, the settings of the unit name it after{" "}
						<Term>Not counted</Term>.
					</li>
					<li>Warhammer Legends units.</li>
				</ul>
			</TextSection>

			<TextSection id="best-attackers" title="How the best attackers are found">
				<p>
					<Term>Best attackers</Term>, in the panel of the defender, ranks the
					units of an army against your target, alone and together with their
					best characters. Each of them gets the weapons that do the most damage
					to it.
				</p>
				<p>
					The attackers that you saved for that army are among them, with a
					bookmark. They attack the way that you saved them: with their weapons,
					rules, modifiers, stratagem and situation.
				</p>
				<p>
					You can choose one of your imported lists instead of an army. Its
					units keep the weapons and characters that the list gives them.
					Characters that the list doesn't attach are ranked on their own and
					with the units of the list that they can join.
				</p>
				<p>
					The list is sorted by the points that it takes to destroy the target
					on average. A unit that costs 100 points and needs two attacks like
					its own for that takes 200 points. So a cheap unit can beat a stronger
					one that costs much more.
				</p>
				<p>
					<Link href={TARGETS_PATH} className={TEXT_LINK}>
						Best units
					</Link>{" "}
					has the same ready for many targets that you often meet, with the five
					best units of every army. They attack as in a new fight: without
					detachments, stratagems, enhancements or cover, on the move and from
					more than half range. Units that fight have charged. A unit is only
					there if it can destroy the target on its own within the five rounds
					of a battle.
				</p>
			</TextSection>

			<TextSection title="How two lists are compared">
				<p>
					<Term>Against another list</Term>, in <Term>My lists</Term>, has every
					unit of one list attack every unit of the other, 2,000 times each.{" "}
					<Term>Best attackers</Term> shows the three units that do the most to
					each target, and <Term>Best targets</Term> the three targets that each
					unit does the most to. Pressing one opens the fight.
				</p>
				<p>
					Your opponent can send you their list with a link, which the share
					button next to its name makes. The list opens right away, and only
					stays if you add it to yours.
				</p>
				<p>
					The plus sign next to a number has the unit attack that target
					together with others. The bar at the bottom shows how much all of them
					destroy, one after the other, and opens them as one fight. If the list
					has another unit like it, pressing the button again adds that one too.
				</p>
				<p>
					<Term>Wounds</Term> is the share of its wounds that the target loses
					on average, and <Term>Points</Term> is what it loses in points. A
					quarter of a target of 300 points is worth more than all of a target
					of 60, so the best targets are sorted by points at first.
				</p>
				<p>
					Both sides have the weapons, enhancements, characters and detachments
					of their lists. Stratagems and the situation, such as cover or
					charging, are left out, and you can add them once the fight is open.
					If a list doesn't say which units its characters are attached to, each
					unit attacks with the one that helps it most. Together, each character
					joins just one of them.
				</p>
			</TextSection>

			<TextSection title="Common questions">
				<Question title="Is Cogitator free?">
					Yes, and it has no ads. You don't need an account either. Signing in
					is only for having your saved fights and units on all of your devices.
				</Question>
				<Question title="Are the units up to date?">
					The units, stratagems and detachments come from{" "}
					<a
						href="https://wahapedia.ru"
						target="_blank"
						rel="noreferrer"
						className={TEXT_LINK}
					>
						Wahapedia
					</a>{" "}
					and are updated every week. The date is at the end of the first page.
				</Question>
				<Question title="How exact are the results?">
					After 10,000 fights, a chance is usually within one percentage point
					of the exact one. Very large fights are played out fewer times, so
					theirs are a little less exact. The same fight always gives the same
					result, so when a number changes, it's because of what you changed.
				</Question>
				<Question title="Why does another calculator say something else?">
					Most often because of a setting, such as cover, half range or an
					ability that's only switched on in one of them. Calculators that just
					multiply averages also miss the damage that's wasted when a model
					dies.
				</Question>
				<Question title="Can I use a unit that isn't in the list?">
					Yes. <Term>Custom unit</Term>, next to the search, lets you enter its
					models and weapons yourself.
				</Question>
				<Question title="Can I use my army list?">
					Yes. <Term>Import list</Term>, next to the search, reads lists from
					the Warhammer 40,000 app, New Recruit, ListForge, BattleScribe and
					Yellowscribe. Their units come with their wargear, enhancements,
					detachments and attached characters, and the list stays in your
					browser.
				</Question>
				<Question title="Does it work on phones, and without a connection?">
					Yes, both. Once you've opened it, it also works offline, and you can
					install it like an app: with <Term>Install the app</Term>, in the menu
					on phones, or from the menu of your browser.
				</Question>
				<Question title="What if I find a mistake?">
					<Term>Report a bug</Term>, at the top of the page or in the menu on
					phones, opens a form on GitHub with the link to the fight filled in.
					Without a GitHub account, please write to <ContactEmail />, best with
					a link to the fight.
				</Question>
			</TextSection>
		</TextPage>
	);
}

/** A word that the app uses, which players find there again. */
function Term({ children }: { children: ReactNode }) {
	return <span className="font-medium text-foreground">{children}</span>;
}

function Step({ name, children }: { name: string; children: ReactNode }) {
	return (
		<li>
			<Term>{name}.</Term> {children}
		</li>
	);
}

function Question({ title, children }: { title: string; children: ReactNode }) {
	return (
		<div className="space-y-1 pt-2">
			<h3 className="font-medium text-foreground">{title}</h3>
			<p>{children}</p>
		</div>
	);
}
