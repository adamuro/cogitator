"use client";

import {
	ArrowLeft,
	ArrowLeftRight,
	ArrowRight,
	Bookmark,
	Play,
	RotateCw,
	ScrollText,
	Shield,
	Swords,
	Undo2,
	X,
} from "lucide-react";
import {
	type CSSProperties,
	type ReactNode,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type Aside,
	goBack,
	isEmpty,
	NOTHING_ASIDE,
	openLink,
	openSaved,
} from "@/battle/aside";
import {
	addAttack,
	type ChangedAttacks,
	changeAttack,
	getAttackerKeys,
	getAttackersPoints,
	getAttacks,
	getSharedType,
	getTakenStratagems,
	getTargetSituation,
	nameAttackers,
	organiseAttackers,
	replaceAttack,
	setAttacks,
} from "@/battle/attackers";
import { listAttacking } from "@/battle/colors";
import { createExample, hasExample, isExample } from "@/battle/example";
import type { Outcome } from "@/battle/outcome";
import type { OpenedFight } from "@/battle/played";
import { getPoints } from "@/battle/points";
import { fitBattle } from "@/battle/refresh";
import {
	getFightName,
	getNameAfter,
	type SavedFight,
	type SavedKind,
} from "@/battle/saved";
import { FIRST_SECTIONS, type Sections } from "@/battle/sections";
import {
	describeFight,
	openFight,
	readFightHash,
	rebuildFight,
} from "@/battle/share";
import {
	EMPTY_BATTLE,
	getSide,
	isNewUnit,
	organise,
	organiseAsList,
	replaceSide,
	setUnit,
} from "@/battle/sides";
import {
	getAttackType,
	getFight,
	getFightFacts,
	NO_SITUATION,
} from "@/battle/simulation";
import { getImplied, NO_STRATAGEMS } from "@/battle/stratagems";
import type {
	Battle,
	BattleDetachment,
	BattleUnit,
	Side,
} from "@/battle/types";
import { getUnitName } from "@/battle/unit";
import { AccountMenu } from "@/components/account-menu";
import { Footer } from "@/components/footer";
import { Logo } from "@/components/logo";
import { Results } from "@/components/results";
import { getAttackerParts } from "@/components/results/attackers";
import { PartChoice } from "@/components/results/part-choice";
import { SequenceResults } from "@/components/results/sequence-results";
import { ThemeSwitch } from "@/components/theme-switch";
import { Button } from "@/components/ui/button";
import { type Toast, ToastProvider, useToast } from "@/components/ui/toast";
import { Working } from "@/components/ui/working";
import { pickAttack, useAnalysis, useSequence } from "@/hooks/analysis";
import {
	CatalogueProvider,
	useCatalogue,
	useDatasheets,
	useDetachmentsById,
	useDetails,
	useStratagems,
} from "@/hooks/catalogue";
import { useColors, useResultColors } from "@/hooks/colors";
import { useHideOnScrollDown } from "@/hooks/hide-on-scroll";
import {
	ImportedListsProvider,
	useImportedLists,
} from "@/hooks/imported-lists";
import { usePageSteps } from "@/hooks/page-steps";
import { useRecentUnits } from "@/hooks/recent-units";
import {
	SavedFightsProvider,
	type ShownFight,
	useShownFight,
} from "@/hooks/saved-fights";
import { forgetStoredState, useStoredState } from "@/hooks/stored-state";
import { type Link, readLink } from "@/lib/links";
import type { Provider } from "@/lib/sign-in";
import { SITE_TITLE } from "@/lib/site";
import {
	BATTLE_KEY,
	FOLDED_KEY,
	OLD_ASIDE_KEY,
	STORAGE_PREFIX,
} from "@/lib/storage";
import { startUnits } from "@/lib/units";
import { cn } from "@/lib/utils";
import { findSame, openLink as openListLink } from "@/lists/import";
import { About } from "./about";
import { AddAttacker } from "./add-attacker";
import { Attacker } from "./attacker";
import { AttackerList } from "./attacker-list";
import { BestAttackers, ListRanking } from "./best-attackers";
import { Defender } from "./defender";
import { Failsafe } from "./failsafe";
import { Matchups } from "./matchups";
import { MobileMenu } from "./mobile-menu";
import { MyLists, type MyListsProps } from "./my-lists";
import { Panel } from "./panel";
import { PanelSections } from "./panel-section";
import { ReportButton } from "./report-button";
import { SavedFightsMenu } from "./saved-fights";
import { ShareButton } from "./share-button";
import { UnitBrowser } from "./unit-browser";
import { UnitSetup } from "./unit-header";

const SECTIONS_KEY = `${STORAGE_PREFIX}sections`;
const EXAMPLE_KEY = `${STORAGE_PREFIX}example`;

/** Which panels the player has folded away. */
type Folded = Record<"attacker" | "defender", boolean>;
const NOT_FOLDED: Folded = { attacker: false, defender: false };
const ALL_FOLDED: Folded = { attacker: true, defender: true };

/**
 * Smaller screens show the panels above the result, which would be far down the page. Until the player unfolds them,
 * they're lines with the names of the units, so that the result shows first.
 */
function getFirstFolded(): Folded {
	return matchMedia("(min-width: 64rem)").matches ? NOT_FOLDED : ALL_FOLDED;
}

/**
 * The widths of the columns, with room for the name of a unit like "Khorne Berzerkers" on one line. The units share a
 * column on smaller screens.
 */
const PANEL_WIDTH = "clamp(20.5rem,23vw,28rem)";
const FOLDED_WIDTH = "3.5rem";

/** The questions of the first page. On phones, their letters leave room for the longest word in the name of a unit. */
const QUESTION =
	"text-4xl font-bold [font-stretch:115%] max-[27rem]:text-[8.25vw]";

/** Which of several attackers is on show. */
interface Shown {
	/** Its place in their order. Its settings are in the panel. */
	index: number;
	/** Whether the results are its own, rather than those of all attackers together. */
	isAlone: boolean;
}

const FIRST_SHOWN: Shown = { index: 0, isAlone: false };

/** Takes the page back to the top, with the columns of the units, which scroll on their own on wide screens. */
function scrollToTop() {
	const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches
		? "instant"
		: "smooth";
	window.scrollTo({ top: 0, behavior });
	for (const column of document.querySelectorAll("[data-scrolls]")) {
		column.scrollTo({ top: 0, behavior });
	}
}

/** The fight that was put aside, which is still there once the player comes back from another page of the site. */
let keptAside: Aside = NOTHING_ASIDE;

interface BattleSimulatorProps {
	/** What the link opens that the player followed, if the page is the one of a link. */
	link?: Link;
	/** Its fight, which the server has played out for its page already. Missing if it couldn't open it, or for a list. */
	opened?: OpenedFight | null;
	/** The services that players can sign in with. */
	providers: Provider[];
}

/**
 * The app, which shows the fight that the player left it with, or the one that a link was shared with. The player's
 * own fight is then put aside, so that they can go back to it until they reload the page. A fight that they saved
 * opens in place of their own. An army list that a link was shared with opens in a window over their own fight.
 */
export function BattleSimulator(props: BattleSimulatorProps) {
	return (
		<Failsafe>
			<ToastProvider>
				<CatalogueProvider>
					<SavedFightsProvider canSignIn={props.providers.length > 0}>
						<ImportedListsProvider canSignIn={props.providers.length > 0}>
							<Simulator {...props} />
						</ImportedListsProvider>
					</SavedFightsProvider>
				</CatalogueProvider>
			</ToastProvider>
		</Failsafe>
	);
}

function Simulator({ link: given, opened, providers }: BattleSimulatorProps) {
	const [stored, store] = useStoredState(BATTLE_KEY, EMPTY_BATTLE);
	// Only until the page is reloaded, so that the way back doesn't linger once the player has moved on.
	const [aside, setAside] = useState(keptAside);
	useEffect(() => {
		keptAside = aside;
	}, [aside]);
	const { link, sharing, setSharing } = useLink(given);
	const isOpening = sharing === "opening";
	/** The fight of a link that came with the page, until the app has put the player's own fight aside for it. */
	const arriving = isOpening ? opened : null;
	/** Whether there's nothing to show yet, since the app has to open the fight or the list of the link itself. */
	const isLoading = isOpening && !arriving;
	const datasheets = useDatasheets();
	const stratagems = useStratagems();
	const detachments = useDetachmentsById();
	const present = arriving?.battle ?? stored ?? EMPTY_BATTLE;
	const whole = useMemo(
		() => fitBattle(present, datasheets, stratagems, detachments),
		[present, datasheets, stratagems, detachments],
	);
	const page = usePageSteps(whole);
	/** The part of the fight that's on show: just one side of it once the player goes back to choose the other one. */
	const battle = arriving ? whole : page.shown;
	/** Changes the fight that's on show, which is all that there is of it from then on. */
	const setBattle = (changed: Battle) => {
		store(changed);
		page.show(changed);
	};
	const attacks = useMemo(() => getAttacks(battle), [battle]);
	const isSeveral = attacks.length > 1;
	const [shown, setShown] = useState(FIRST_SHOWN);
	const index = Math.min(shown.index, attacks.length - 1);
	const isAlone = !isSeveral || shown.isAlone;
	/** The fight of the attacker whose settings are in the panel. It's the whole fight if there are no others. */
	const attack = attacks[index] ?? battle;
	const { attacker, defender } = attack;
	const isComplete = Boolean(attacker && defender);
	const facts = getFightFacts(attack);
	// The fight and each side of it, described the way that they're saved, which needs the catalogue.
	const described = useMemo(() => {
		if (!isComplete || datasheets.size === 0) return null;
		const describe = (part: Battle) =>
			describeFight(part, datasheets, stratagems, detachments);
		return {
			fight: describe(battle),
			attacker: describe(getSide(attack, "attacker")),
			defender: describe(getSide(battle, "defender")),
		};
	}, [isComplete, battle, attack, datasheets, stratagems, detachments]);
	const [shownFight, lastFight] = useShownFight(
		"fight",
		described?.fight ?? null,
	);
	const [shownAttacker, lastAttacker] = useShownFight(
		"attacker",
		described?.attacker ?? null,
	);
	const [shownDefender, lastDefender] = useShownFight(
		"defender",
		described?.defender ?? null,
	);
	const recent = useRecentUnits(stored, {
		attacker: lastAttacker.id,
		defender: lastDefender.id,
	});
	const [storedSections, setSections] = useStoredState(
		SECTIONS_KEY,
		FIRST_SECTIONS,
	);
	const sections = storedSections ?? FIRST_SECTIONS;
	const changeSections = (side: Side, changed: Sections) =>
		setSections({ ...sections, [side]: changed });
	/** Whether the player opened the example, and hasn't put other units in it or opened another fight since. */
	const [isExampleOpen, setExampleOpen] = useStoredState(EXAMPLE_KEY, false);
	useEffect(() => {
		if (isExampleOpen && stored && !isExample(stored)) setExampleOpen(false);
	});
	/** Shows another fight than the one that the player was changing. */
	const showFight = (opened: Battle) => {
		setExampleOpen(false);
		setBattle(opened);
		setSections(FIRST_SECTIONS);
		setShown(FIRST_SHOWN);
	};
	const toast = useToast();
	/**
	 * Changes the fight in a way that the player can take back from a toast. The fight then comes back the way that it
	 * was on show: with the same steps to go back, the same attacker in the panel, the same sections open, the same way
	 * back to a fight that a link put aside, and the same saved fights that the player can save their changes to.
	 * @param said What the toast says about the change.
	 */
	const changeUndoably = (
		said: Omit<Toast, "onUndo">,
		changeFight: () => void,
	) => {
		if (!stored) return changeFight();
		const before = {
			battle: stored,
			steps: page.trail,
			sections,
			shown,
			aside,
			last: [lastFight.id, lastAttacker.id, lastDefender.id] as const,
		};
		changeFight();
		toast({
			...said,
			onUndo: () => {
				store(before.battle);
				page.restore(before.steps);
				setSections(before.sections);
				setShown(before.shown);
				setAside(before.aside);
				lastFight.set(before.last[0]);
				lastAttacker.set(before.last[1]);
				lastDefender.set(before.last[2]);
			},
		});
	};
	const [storedFolded, setFolded] = useStoredState(FOLDED_KEY, getFirstFolded);
	const linked = useRef<Battle>(null);
	// Once the fight that the player left the app with has been read, so that it doesn't replace the shared one.
	useSharedFight(
		link?.kind === "fight" ? link.code : undefined,
		arriving,
		stored &&
			((battle: Battle) => {
				linked.current = battle;
				setAside(openLink(stored, battle));
				// The player didn't make the changes to a fight that someone else shared.
				lastFight.set(null);
				lastAttacker.set(null);
				lastDefender.set(null);
				showFight(battle);
				page.restart();
				// Its result stays where it is, at the top, even if the player left a panel unfolded above it.
				if (getFirstFolded() === ALL_FOLDED) setFolded(ALL_FOLDED);
			}),
		setSharing,
	);
	/** The id of the list that a link opened, which the player can have had before. */
	const [listOfLink, setListOfLink] = useState<string>();
	/** Whether the window that it opened in still is. */
	const [isListShown, setListShown] = useState(false);
	useSharedList(
		link?.kind === "list" ? link.code : undefined,
		(id) => {
			setListOfLink(id);
			setListShown(true);
		},
		setSharing,
	);
	// The page of a link is named after its fight, which the app shows until the player changes it or opens another one,
	// or after its list, until the window with that closes.
	useEffect(() => {
		if (!isOpening && !isListShown && stored !== linked.current) {
			document.title = SITE_TITLE;
		}
	}, [isOpening, isListShown, stored]);
	// Earlier versions remembered the fight that was put aside after the page was closed.
	useEffect(() => forgetStoredState(OLD_ASIDE_KEY), []);
	/** The fight that was saved, or null if one of its datasheets is gone from the catalogue. */
	const rebuildSaved = ({ fight }: SavedFight) => {
		try {
			return rebuildFight(fight, datasheets, stratagems, detachments);
		} catch {
			return null;
		}
	};
	/** Shows a fight in place of the one on show, which the player can get back from a toast. */
	const replaceFight = (opened: Battle, said: Omit<Toast, "onUndo">) => {
		if (!stored) return;
		const open = () => {
			setAside(openSaved(stored, aside));
			showFight(opened);
		};
		// Without units, there's nothing to get back.
		if (isEmpty(battle) && !page.isFightHidden) open();
		else changeUndoably(said, open);
	};
	const openSavedFight = (saved: SavedFight) => {
		const opened = stored && rebuildSaved(saved);
		if (!opened) return false;
		replaceFight(opened, {
			icon: Bookmark,
			message: "Opened",
			name: saved.name,
		});
		return true;
	};
	/** Shows a fight that isn't a saved one, from its top. */
	const openFromTop = (opened: Battle) => {
		replaceFight(opened, {
			icon: Swords,
			message: "Opened",
			name: getFightName(opened),
		});
		window.scrollTo({ top: 0 });
	};
	/** Changes the attackers, of which the one at the index is in the panel from now on. */
	const changeAttacks = (changed: ChangedAttacks) => {
		setBattle(setAttacks(battle, changed.attacks));
		setShown({ ...shown, index: changed.index });
	};
	const change = (side: Side, changed: Battle) => {
		if (side === "attacker") {
			changeAttacks(changeAttack(attacks, index, changed));
		} else {
			setBattle(replaceSide(battle, changed, "defender"));
		}
	};
	/** Puts the attack of another unit, which can be a saved one, in the place of the one in the panel. */
	const showAttack = (chosen: Battle, saved?: SavedFight) => {
		changeAttacks(replaceAttack(attacks, index, chosen));
		changeSections("attacker", {});
		// It can differ from the saved one, such as in the type of attack that it was ranked by, which can be saved too.
		if (saved) lastAttacker.set(saved.id);
	};
	/**
	 * Puts a saved unit in the place of the one in the panel, with everything that was chosen for it. The player can get
	 * the one before back from a toast.
	 */
	const openSavedUnit = (side: Side, saved: SavedFight) => {
		const opened = stored && rebuildSaved(saved);
		if (!opened) return false;
		const open = () => {
			const changed = replaceSide(attack, opened, side);
			if (side === "attacker") return showAttack(changed, saved);
			change(side, changed);
			changeSections(side, {});
			// It can differ from the saved one, whose stratagem can be gone since.
			lastDefender.set(saved.id);
		};
		if (attack[side] || page.isFightHidden) {
			changeUndoably(
				{ icon: Bookmark, message: "Opened", name: saved.name },
				open,
			);
		} else open();
		return true;
	};
	/** Adds an attacker, which can be a saved one. Its settings are then in the panel, next to what all of them do. */
	const addAttacker = (added: Battle, saved?: SavedFight) => {
		const changed = addAttack(attacks, added);
		setBattle(setAttacks(battle, changed.attacks));
		setShown({ index: changed.index, isAlone: false });
		changeSections("attacker", {});
		// It can differ from the saved one, such as if another attacker uses its stratagem already.
		if (saved) lastAttacker.set(saved.id);
	};
	const goBackToAside = () => {
		const swapped = stored && goBack(stored, aside);
		if (!swapped) return;
		showFight(swapped[0]);
		setAside(swapped[1]);
	};
	const alone = useAnalysis(attack, arriving?.played);
	const sequence = useSequence(isSeveral ? attacks : null, arriving?.played);
	const { isFailed, retry } = isAlone ? alone : sequence;
	// What an attacker does on its own is known once all of them are, so that choosing another one shows it at once.
	const latest = alone.analysis;
	const known =
		latest?.battle !== attack && sequence.analysis?.attacks === attacks
			? pickAttack(sequence.analysis, index)
			: null;
	const analysis = known ? { ...known, repeats: latest?.repeats } : latest;
	const isAwaited =
		isComplete &&
		!(isFailed || retry || (isAlone ? analysis : sequence.analysis));
	/** Whether the first result is on its way, which it isn't if nothing can attack. */
	const isResultDue = useMemo(
		() => isAwaited && (isAlone ? [attack] : attacks).some(getFight),
		[isAwaited, isAlone, attack, attacks],
	);
	const colors = useColors(listAttacking(attack));
	const resultColors = useResultColors(colors, analysis?.battle);
	const keys = getAttackerKeys(attacks);
	const attackerColors = useColors(keys);
	const sequenceColors = useResultColors(attackerColors, sequence.analysis);
	const [noun, setNoun] = useState<Outcome["noun"] | null>(null);
	const measure = { noun, onChooseNoun: setNoun };
	// Until the app has started, only phones show a fight that came with the page, above which the panels are folded.
	const folded = arriving ? ALL_FOLDED : (storedFolded ?? NOT_FOLDED);
	const isAllFolded = folded.attacker && folded.defender;
	// The result goes first, as long as nothing else on the page needs the units.
	const needsUnits =
		isLoading ||
		(!arriving && stored !== null && !(isResultDue && isAllFolded));
	useEffect(() => {
		if (needsUnits) startUnits();
	}, [needsUnits]);
	// Panels fold smoothly once the player folds one, but not when the page opens with them folded.
	const [isFoldAnimated, setFoldAnimated] = useState(false);
	const fold = (side: keyof Folded, isFolded: boolean) => {
		setFoldAnimated(true);
		setFolded({ ...folded, [side]: isFolded });
	};

	/** A new unit starts with the same sections open as every unit. One from a list comes with its detachments. */
	const changeUnit = (
		side: Side,
		unit: BattleUnit,
		detachments?: BattleDetachment[],
	) => {
		const changed = setUnit(attack, side, unit);
		change(
			side,
			detachments ? organiseAsList(changed, side, detachments) : changed,
		);
		if (isNewUnit(unit, attack[side])) changeSections(side, {});
	};
	/**
	 * Puts a unit that was ranked, which can be a saved one, in the place of the attacker in the panel. The player can get
	 * the one before back from a toast.
	 */
	const replaceAttacker = (changed: Battle, saved?: SavedFight) =>
		changeUndoably(
			saved
				? { icon: Bookmark, message: "Opened", name: saved.name }
				: {
						icon: Swords,
						message: "New attacker",
						name: changed.attacker ? getUnitName(changed.attacker) : undefined,
					},
			() => showAttack(changed, saved),
		);
	/**
	 * Puts a unit on a side, in the detachments of the list that it's from, if it's from one. In the place of another one,
	 * or of a fight that the player went back from, they can get that back from a toast. One that's the first on its side
	 * starts the next page at its top.
	 */
	const chooseUnit = (
		side: Side,
		unit: BattleUnit,
		detachments?: BattleDetachment[],
	) => {
		const choose = () => changeUnit(side, unit, detachments);
		if (attack[side] || page.isFightHidden) {
			changeUndoably(
				{
					icon: side === "attacker" ? Swords : Shield,
					message: side === "attacker" ? "New attacker" : "New defender",
					name: getUnitName(unit),
				},
				choose,
			);
		} else choose();
		if (!attack[side]) window.scrollTo({ top: 0 });
	};
	/** Makes a unit that was ranked the attacker, in the place of the one in the panel if there's one. */
	const chooseRanked = (changed: Battle, saved?: SavedFight) => {
		if (attacker || page.isFightHidden) replaceAttacker(changed, saved);
		else showAttack(changed, saved);
		if (!attacker) window.scrollTo({ top: 0 });
	};
	/**
	 * The armies go with their units, but the stratagems are for the other side of the fight. Since they're gone, and so
	 * is the situation, the player can take it back from a toast.
	 */
	const swapSides = () => {
		if (!attacker || !defender) return;
		changeUndoably({ icon: ArrowLeftRight, message: "Swapped sides" }, () =>
			setBattle({
				...battle,
				attacker: defender,
				defender: attacker,
				attackType: getAttackType(defender, battle.attackType),
				situation: NO_SITUATION,
				stratagems: NO_STRATAGEMS,
				detachments: {
					attacker: battle.detachments.defender,
					defender: battle.detachments.attacker,
				},
			}),
		);
	};
	// There can be several attackers, but just one defender.
	const onSwap = isComplete && !isSeveral ? swapSides : null;

	const backLabel = aside.isShared
		? "Back to shared fight"
		: "Back to your fight";
	const backLabelRoom = aside.battle ? "max-lg:sr-only" : undefined;
	const shareProps = { battle, datasheets, stratagems, detachments };
	const sharedFight = described?.fight ?? null;
	/** What a list of saved fights needs, or one of saved units, for the part of the fight on show that it's about. */
	const getSavedProps = <T extends SavedKind>(kind: T, part: Battle) => ({
		kind,
		name: isComplete ? getFightName(part) : null,
		fight: described?.[kind] ?? null,
		canOpen: datasheets.size > 0,
		providers,
		getNewName: (saved: SavedFight) =>
			getNameAfter(saved, rebuildSaved(saved), part),
	});
	const savedFightsProps = {
		...getSavedProps("fight", battle),
		...shownFight,
		onOpen: openSavedFight,
	};
	const getSavedUnitsProps = (side: Side, shownUnit: ShownFight) => ({
		...getSavedProps(side, getSide(attack, side)),
		...shownUnit,
		onOpen: (saved: SavedFight) => openSavedUnit(side, saved),
	});

	/** What both panels need for their column. */
	const getPanelProps = (side: Side) => ({
		side,
		isFolded: folded[side],
		isNarrow: isAllFolded,
		isAnimated: isFoldAnimated,
		onFold: (isFolded: boolean) => fold(side, isFolded),
	});
	/** What both panels need for the settings of their unit. */
	const getSideProps = (side: Side) => ({
		situation: attack.situation,
		stratagem: attack.stratagems[side],
		detachments: attack.detachments[side],
		onChange: (unit: BattleUnit) => changeUnit(side, unit),
		onChangeSituation: (situation: Battle["situation"]) =>
			change(side, { ...attack, situation }),
		onChangeStratagem: (used: Battle["stratagems"][Side]) =>
			change(side, {
				...attack,
				stratagems: { ...attack.stratagems, [side]: used },
			}),
	});
	/** It's on a line of its own, below the units that are there. */
	const addButton = (
		<div className="pl-1.5">
			<AddAttacker
				attacks={attacks}
				beside={attack}
				recent={recent.attacker}
				onAdd={addAttacker}
				onOpenSaved={(saved) => {
					const opened = rebuildSaved(saved);
					if (opened) addAttacker(opened, saved);
				}}
			/>
		</div>
	);

	/** The side that the player chooses a unit for, until both have one. */
	const choosing = attacker ? "defender" : "attacker";
	/** The datasheet that they chose for it before they went back, by its id. */
	const chosen = getDatasheet(whole[choosing]);
	const header = useRef<HTMLElement>(null);
	useHideOnScrollDown(header);
	const { window: pageWindow } = page.step;
	const isRankingOpen = pageWindow?.kind === "attackers";
	const listsButton = useRef<HTMLButtonElement>(null);
	const menuButton = useRef<HTMLButtonElement>(null);
	/** Gives the focus back to the button that the lists were opened with, in the header or in the menu on phones. */
	const focusLists = (event: Event) => {
		event.preventDefault();
		[listsButton.current, menuButton.current]
			.find((button) => button && button.getClientRects().length > 0)
			?.focus();
	};
	const myListsProps: MyListsProps = {
		target: defender ? getUnitName(defender) : null,
		onChoose: chooseUnit,
		onRank: (list) => page.openWindow({ kind: "ranking", list }),
		onCompare: (list) => page.openWindow({ kind: "matchups", list }),
		canSignIn: providers.length > 0,
	};

	// What goes with a fight that's there already isn't shown until the app has loaded and knows that one opens.
	const hiddenForLink = !stored && "in-data-[opening=link]:invisible";

	return (
		// The script in the layout marks the page before it's shown if a fight opens in it, so that the first page doesn't
		// flash up. A remembered fight is there in a moment. One from a link can take longer, so the page says so until it's
		// on show.
		<div
			className={cn(
				"transition-opacity duration-300",
				!stored && "in-data-[opening=remembered]:opacity-0",
			)}
		>
			{/*
			 * Smaller screens only have room for the account next to the logo, so the rest is in a menu. Below 64rem, where
			 * the units scroll with the page, the header slides away while the player scrolls down, and back when they
			 * scroll up.
			 */}
			<header
				ref={header}
				className="sticky top-0 z-20 grid h-14 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b bg-background px-2 transition-transform duration-200 motion-reduce:transition-none max-lg:data-hidden:-translate-y-full md:px-5"
			>
				{!isLoading && (
					<>
						<div
							className={cn(
								"col-start-1 row-start-1 justify-self-start md:hidden",
								hiddenForLink,
							)}
						>
							<MobileMenu
								ref={menuButton}
								back={
									aside.battle && {
										label: backLabel,
										title: getFightName(aside.battle),
										onBack: goBackToAside,
									}
								}
								onSwap={onSwap}
								share={isComplete ? shareProps : null}
								fight={sharedFight}
								savedFights={savedFightsProps}
								lists={myListsProps}
							/>
						</div>
						<div
							className={cn(
								"col-start-1 row-start-1 hidden max-w-full min-w-0 justify-self-start md:flex",
								hiddenForLink,
							)}
						>
							{/* Only their icons on tablets while the way back is there, which leaves it room. */}
							<MyLists {...myListsProps}>
								<Button
									ref={listsButton}
									variant="ghost"
									size="sm"
									title="My lists"
								>
									<ScrollText />
									<span className={backLabelRoom}>My lists</span>
								</Button>
							</MyLists>
							<SavedFightsMenu
								{...savedFightsProps}
								labelClassName={backLabelRoom}
							/>
							{aside.battle && (
								<Button
									variant="ghost"
									size="sm"
									title={getFightName(aside.battle)}
									onClick={goBackToAside}
									className="min-w-0 shrink"
								>
									<Undo2 />
									<span className="truncate">{backLabel}</span>
								</Button>
							)}
						</div>
					</>
				)}
				<div className="col-start-2 row-start-1 flex">
					<button
						type="button"
						title="Back to the top"
						onClick={scrollToTop}
						className="flex cursor-pointer rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
					>
						<Logo />
					</button>
				</div>
				<div className="col-start-3 row-start-1 flex items-center justify-self-end">
					{/* What's about the fight, with a line between it and what's about the app. */}
					{!isLoading && isComplete && (
						<div className="hidden items-center md:flex">
							{onSwap && (
								<Button
									variant="ghost"
									size="sm"
									title="Swap sides"
									onClick={onSwap}
								>
									<ArrowLeftRight />
									{/* Only the icons on narrow screens, which leaves the logo room. */}
									<span className="max-lg:sr-only">Swap sides</span>
								</Button>
							)}
							<ShareButton {...shareProps} labelClassName="max-lg:sr-only" />
							<span aria-hidden className="mr-3.5 ml-2.5 h-5 w-px bg-border" />
						</div>
					)}
					{/* Phones have both in the menu. They're there before the app has loaded, so that neither moves then. */}
					<ThemeSwitch className="mx-1.5 max-md:hidden" />
					<ReportButton
						fight={sharedFight}
						className="max-md:hidden"
						labelClassName="sr-only"
					/>
					<AccountMenu providers={providers} />
				</div>
			</header>
			<ListRanking
				attack={attack}
				list={pageWindow?.kind === "ranking" ? pageWindow.list : null}
				onChoose={chooseRanked}
				onClose={page.closeWindow}
				onCloseAutoFocus={focusLists}
			/>
			<Matchups
				list={pageWindow?.kind === "matchups" ? pageWindow.list : null}
				onChoose={openFromTop}
				onClose={page.closeWindow}
				onCloseAutoFocus={focusLists}
			/>
			{listOfLink && (
				<MyLists
					{...myListsProps}
					opened={listOfLink}
					onClose={() => setListShown(false)}
					onCloseAutoFocus={focusLists}
				/>
			)}
			{sharing === "failed" && (
				<div
					role="alert"
					className="flex items-center justify-between gap-3 border-b py-1 pr-2 pl-5 text-sm text-muted-foreground"
				>
					The {link?.kind} in this link couldn't be opened.
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Close"
						onClick={() => setSharing("none")}
					>
						<X />
					</Button>
				</div>
			)}
			{!isOpening && isExampleOpen && isExample(battle) && (
				<div className="flex items-center justify-between gap-2 border-b py-1 pr-2.5 pl-5 text-sm text-muted-foreground md:justify-center md:pl-2.5">
					This is an example.
					<Button
						variant="ghost"
						size="sm"
						onClick={() => {
							store(EMPTY_BATTLE);
							page.restart();
							window.scrollTo({ top: 0 });
						}}
						className="text-foreground"
					>
						Pick your own units
						{/* The smallest phones only have room for the words. */}
						<ArrowRight className="max-[22rem]:hidden" />
					</Button>
				</div>
			)}
			{/* The same one before and after the app has loaded, so that the cog keeps turning. */}
			{(isOpening || !stored) && (
				<Working
					className={cn(
						!isOpening && "hidden in-data-[opening=link]:grid",
						arriving && "max-sm:hidden",
					)}
				>
					Loading the {link?.kind ?? "fight"}…
				</Working>
			)}
			{isLoading ? null : attacker && defender ? (
				<main
					style={
						{
							"--attacker": folded.attacker ? FOLDED_WIDTH : PANEL_WIDTH,
							"--defender": folded.defender ? FOLDED_WIDTH : PANEL_WIDTH,
							"--sidebar": isAllFolded ? FOLDED_WIDTH : PANEL_WIDTH,
						} as CSSProperties
					}
					className={cn(
						"transition-[grid-template-columns] duration-300 lg:grid lg:grid-cols-[var(--sidebar)_minmax(0,1fr)] wide:grid-cols-[var(--attacker)_minmax(0,1fr)_var(--defender)]",
						arriving && "sm:hidden lg:hidden",
					)}
				>
					<h1 className="sr-only">{getFightName(battle)}</h1>
					<div
						data-scrolls
						className="lg:sticky lg:top-14 lg:flex lg:h-[calc(100dvh-3.5rem)] lg:flex-col lg:overflow-y-auto lg:border-r wide:contents"
					>
						<Panel
							{...getPanelProps("attacker")}
							title={isSeveral ? "Attackers" : "Attacker"}
							name={nameAttackers(attacks)}
							points={getAttackersPoints(attacks)}
							className="wide:border-r"
						>
							<PanelSections
								unit={attacker}
								sections={sections.attacker}
								onChange={(changed) => changeSections("attacker", changed)}
							>
								{isSeveral && (
									<AttackerList
										attacks={attacks}
										colors={attackerColors}
										chosen={index}
										onChoose={(place) => setShown({ ...shown, index: place })}
										onChange={changeAttacks}
										onRemove={(changed, name) =>
											changeUndoably(
												{ icon: X, message: "Removed", name },
												() => changeAttacks(changed),
											)
										}
									>
										{addButton}
									</AttackerList>
								)}
								<UnitSetup
									side="attacker"
									unit={attacker}
									saved={getSavedUnitsProps("attacker", shownAttacker)}
									recent={recent.attacker}
									onChange={(unit, detachments) =>
										changeUnit("attacker", unit, detachments)
									}
									onRemove={(unit, name) =>
										changeUndoably({ icon: X, message: "Removed", name }, () =>
											changeUnit("attacker", unit),
										)
									}
								>
									{!isSeveral && addButton}
								</UnitSetup>
								<Attacker
									{...getSideProps("attacker")}
									unit={attacker}
									target={defender}
									attackType={attack.attackType}
									facts={facts}
									implied={getImplied(
										attack.stratagems.attacker,
										attack.attackType,
									)}
									taken={getTakenStratagems(attacks, index)}
									hasOthers={isSeveral}
									colors={isAlone ? colors : undefined}
									onChangeType={(attackType) =>
										change("attacker", { ...attack, attackType })
									}
									onChangeDetachments={(chosen) =>
										changeAttacks({
											attacks: organiseAttackers(attacks, index, chosen),
											index,
										})
									}
								/>
							</PanelSections>
						</Panel>
						<Panel
							{...getPanelProps("defender")}
							title="Defender"
							name={getUnitName(defender)}
							points={getPoints(defender)}
							isUsed={isRankingOpen}
							className="border-t wide:order-last wide:border-t-0 wide:border-l"
						>
							<PanelSections
								unit={defender}
								sections={sections.defender}
								onChange={(changed) => changeSections("defender", changed)}
							>
								<UnitSetup
									side="defender"
									unit={defender}
									saved={getSavedUnitsProps("defender", shownDefender)}
									recent={recent.defender}
									onChange={(unit, detachments) =>
										changeUnit("defender", unit, detachments)
									}
									onRemove={(unit, name) =>
										changeUndoably({ icon: X, message: "Removed", name }, () =>
											changeUnit("defender", unit),
										)
									}
								>
									<BestAttackers
										attack={attack}
										isOpen={isRankingOpen}
										onOpen={() => page.openWindow({ kind: "attackers" })}
										onChoose={replaceAttacker}
										onClose={page.closeWindow}
									/>
								</UnitSetup>
								<Defender
									{...getSideProps("defender")}
									unit={defender}
									attackType={getSharedType(attacks)}
									target={getTargetSituation(attacks)}
									onChangeDetachments={(chosen) =>
										change("defender", organise(attack, "defender", chosen))
									}
								/>
							</PanelSections>
						</Panel>
					</div>
					<section className="flex flex-col lg:min-h-[calc(100dvh-3.5rem)]">
						<h2 className="sr-only">Result</h2>
						{isSeveral && (
							<PartChoice
								noun="attackers"
								parts={getAttackerParts(attacks, attackerColors)}
								chosen={isAlone ? (keys[index] ?? null) : null}
								onChoose={(key) =>
									setShown({
										index: key === null ? index : keys.indexOf(key),
										isAlone: key !== null,
									})
								}
								className="px-3 pt-3"
							/>
						)}
						{retry ? (
							<Message>
								The fight couldn't be played out, because part of Cogitator
								didn't load.
								<Button variant="outline" onClick={retry} className="mt-4 flex">
									<RotateCw />
									Try again
								</Button>
							</Message>
						) : isFailed ? (
							<Message>
								Something in this fight can't be simulated. Try changing the
								last thing you changed.
							</Message>
						) : isAlone && analysis ? (
							<Results
								title={isSeveral ? "Result on its own" : "Result"}
								analysis={analysis}
								colors={resultColors}
								{...measure}
								isOutdated={analysis.battle !== attack}
							/>
						) : !isAlone && sequence.analysis ? (
							<SequenceResults
								analysis={sequence.analysis}
								colors={sequenceColors}
								{...measure}
								isOutdated={sequence.analysis.attacks !== attacks}
							/>
						) : isResultDue ? (
							<FirstResult isContinued={sharing === "opened"} />
						) : (
							<Message>
								{facts.attackerEngaged || facts.targetEngaged
									? `Nothing can shoot while the ${facts.attackerEngaged ? "attacker" : "target"} is engaged.`
									: "Add at least one weapon and one model to see the result."}
							</Message>
						)}
						{/* The page ends in this column, so the lines of the columns next to it reach the bottom. */}
						<Footer className="mx-3 mt-auto px-5" />
					</section>
				</main>
			) : (
				<main
					className={cn(
						"flex min-h-[calc(100dvh-3.5rem)] flex-col px-5 pt-10",
						!stored && "in-data-[opening=link]:hidden",
					)}
				>
					<div className="mb-6 space-y-3">
						{attacker ? (
							<>
								<h1 className={QUESTION}>
									Who does {attacker.parts[0]?.name} attack?
								</h1>
								<Button
									variant="ghost"
									size="sm"
									onClick={page.changeFirstUnit}
									className="-ml-2.5 text-muted-foreground"
								>
									<ArrowLeft />
									Change the attacker
								</Button>
							</>
						) : defender ? (
							<>
								<h1 className={QUESTION}>
									Who attacks {defender.parts[0]?.name}?
								</h1>
								<Button
									variant="ghost"
									size="sm"
									onClick={page.changeFirstUnit}
									className="-ml-2.5 text-muted-foreground"
								>
									<ArrowLeft />
									Change the defender
								</Button>
							</>
						) : (
							<>
								<h1 className="text-sm font-medium text-muted-foreground">
									Warhammer 40k damage calculator
								</h1>
								<h2 className={QUESTION}>Who attacks?</h2>
								<p className="text-pretty text-muted-foreground">
									Pick two Warhammer 40,000 units, and Cogitator plays out their
									fight 10,000 times to show how it usually ends.
								</p>
								{/* It's there at once, so that nothing moves once the units have loaded. */}
								{(datasheets.size === 0 || hasExample(datasheets)) && (
									<Button
										variant="secondary"
										size="sm"
										disabled={datasheets.size === 0}
										onClick={() => {
											const example = createExample(datasheets);
											if (!example) return;
											openFromTop(example);
											setExampleOpen(true);
										}}
									>
										<Play />
										See an example
									</Button>
								)}
							</>
						)}
					</div>
					<UnitBrowser
						key={choosing}
						side={choosing}
						place={page.step}
						onVisit={page.visit}
						chosen={chosen}
						recent={recent[choosing]}
						onSelect={(unit, detachments) => {
							const isChosen = chosen && getDatasheet(unit) === chosen;
							// Units of a list are set up in their own way.
							if (!isChosen || detachments) {
								return chooseUnit(choosing, unit, detachments);
							}
							page.keepUnit(choosing);
							window.scrollTo({ top: 0 });
						}}
						onOpenSaved={(saved) => {
							openSavedUnit(choosing, saved);
							window.scrollTo({ top: 0 });
						}}
						onClose={
							page.isFightHidden
								? () => {
										page.showFight();
										window.scrollTo({ top: 0 });
									}
								: undefined
						}
						className="rounded-xl bg-card"
					/>
					{!attacker && !defender && <About className="mt-16" />}
					<Footer className="mt-auto border-t-0 pt-16" />
				</main>
			)}
		</div>
	);
}

/** How far opening the link is, if there is one. */
type Sharing = "none" | "opening" | "opened" | "failed";

/** The code of the link that the app has opened. Next.js still gives it to the page after another page of the site. */
let openedCode: string | undefined;

/**
 * What the link opens that the page is for, and how far that is.
 * @param given What it opens if the server knew it from the address.
 */
function useLink(given: Link | undefined) {
	const [link, setLink] = useState(
		given?.code === openedCode ? undefined : given,
	);
	const [sharing, setSharing] = useState<Sharing>(link ? "opening" : "none");

	// The pages of the best units link to the first page with a fight in its address. Without a connection, a link that
	// a player shared shows the first page too.
	useEffect(() => {
		if (given) return;
		const found = readLink(window.location);
		if (!found) return;
		setLink(found);
		setSharing("opening");
	}, [given]);

	// Browsers don't load anything for a link that only changes the end of the address, as when the player pastes one
	// from the best units where the app is open already.
	useEffect(() => {
		const reload = () => {
			if (readFightHash(window.location.hash)) window.location.reload();
		};
		window.addEventListener("hashchange", reload);
		return () => window.removeEventListener("hashchange", reload);
	}, []);

	return { link, sharing, setSharing };
}

/**
 * Has the page forget its link once that's open, so that reloading it, or coming back from another page of the site,
 * leads to what the player has done since.
 */
function leaveLink(code: string) {
	openedCode = code;
	document.documentElement.dataset.opening = "remembered";
	window.history.replaceState(null, "", "/");
}

/**
 * Opens the fight of a link in place of the player's own one, as soon as that has been read. One that didn't come with
 * the page also has to wait for the catalogue.
 * @param arriving The fight as it came with the page.
 */
function useSharedFight(
	code: string | undefined,
	arriving: OpenedFight | null | undefined,
	open: ((battle: Battle) => void) | null,
	setSharing: (sharing: Sharing) => void,
) {
	const { isError, datasheets, stratagems, detachments } = useCatalogue();
	const isStarted = useRef(false);

	useEffect(() => {
		if (!code || !open || isStarted.current) return;
		if (!arriving && datasheets.size === 0 && !isError) return;

		isStarted.current = true;
		const opening = arriving
			? Promise.resolve(arriving.battle)
			: openFight(code, datasheets, stratagems, detachments);
		opening
			.then((battle) => {
				open(battle);
				setSharing("opened");
			})
			.catch(() => setSharing("failed"))
			.finally(() => leaveLink(code));
	}, [
		code,
		arriving,
		open,
		setSharing,
		datasheets,
		stratagems,
		detachments,
		isError,
	]);
}

/**
 * Opens the list of a link among the player's own ones, once everything that its units need has loaded. It isn't kept
 * unless the player adds it.
 * @param open Shows a list, by its id. If the player has the same list already, it's that one.
 */
function useSharedList(
	code: string | undefined,
	open: (id: string) => void,
	setSharing: (sharing: Sharing) => void,
) {
	const { data: catalogue, isError } = useCatalogue();
	const details = useDetails(code !== undefined);
	const { lists, showShared } = useImportedLists();
	const isStarted = useRef(false);

	useEffect(() => {
		if (!code || isStarted.current) return;
		// Without the full profiles, the list only says more about what makes no difference.
		const isReady = catalogue && (details.data || details.isError);
		if (!isReady && !isError) return;

		isStarted.current = true;
		try {
			if (!catalogue) throw new Error("The units didn't load.");
			const list = openListLink(code, catalogue);
			const same = findSame(list, lists, catalogue, details.data);
			if (!same) showShared(list);
			open((same ?? list).id);
			setSharing("opened");
		} catch {
			setSharing("failed");
		}
		leaveLink(code);
	}, [
		code,
		open,
		setSharing,
		catalogue,
		isError,
		details.data,
		details.isError,
		lists,
		showShared,
	]);
}

/** The id of a unit's datasheet, unless it's a custom one. */
function getDatasheet(unit: BattleUnit | null): string | undefined {
	const main = unit?.parts[0];
	return main?.custom ? undefined : main?.id;
}

/** Says why there's no result. */
function Message({ children }: { children: ReactNode }) {
	return <p className="p-5 text-muted-foreground">{children}</p>;
}

interface FirstResultProps {
	/** Whether the player has been waiting for the fight itself already. */
	isContinued: boolean;
}

/**
 * Keeps the place of the first result until it's there, so that the footer doesn't show up there for a moment. That's
 * soon, so it only says what's going on if it takes longer, as on slow phones, or if the page said that it's loading
 * just before.
 */
function FirstResult({ isContinued }: FirstResultProps) {
	return (
		<div className="min-h-dvh">
			<Working
				className={cn(
					!isContinued &&
						"animate-in delay-700 duration-300 fill-mode-backwards fade-in",
				)}
			>
				Playing out the fight…
			</Working>
		</div>
	);
}
