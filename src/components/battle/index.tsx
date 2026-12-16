"use client";

import { ArrowLeft, ArrowLeftRight, Undo2, X } from "lucide-react";
import {
	type CSSProperties,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	type Aside,
	goBack,
	NOTHING_ASIDE,
	openLink,
	openSaved,
} from "@/battle/aside";
import { assignColors, type ColorSlots } from "@/battle/colors";
import { fitBattle } from "@/battle/refresh";
import {
	getFightName,
	getNameAfter,
	type SavedFight,
	type SavedKind,
} from "@/battle/saved";
import { FIRST_SECTIONS, type Sections } from "@/battle/sections";
import { describeFight, openFight, rebuildFight } from "@/battle/share";
import { EMPTY_BATTLE, getSide, replaceSide } from "@/battle/sides";
import {
	addRules,
	getAttackingWeapons,
	getAttackType,
	getFightFacts,
	NO_SITUATION,
} from "@/battle/simulation";
import {
	addStratagem,
	getImplied,
	isCore,
	NO_STRATAGEMS,
} from "@/battle/stratagems";
import type {
	Battle,
	BattleDetachment,
	BattleStratagem,
	BattleUnit,
	Side,
} from "@/battle/types";
import type { Detachment, Stratagem, Unit } from "@/catalogue/types";
import { AccountMenu } from "@/components/account-menu";
import { Footer } from "@/components/footer";
import { Logo } from "@/components/logo";
import { Results } from "@/components/results";
import { Button } from "@/components/ui/button";
import { useAnalysis } from "@/hooks/analysis";
import {
	useCatalogue,
	useDatasheets,
	useDetachmentsById,
	useStratagems,
} from "@/hooks/catalogue";
import { useHideOnScrollDown } from "@/hooks/hide-on-scroll";
import {
	SavedFightsProvider,
	type ShownFight,
	useShownFight,
} from "@/hooks/saved-fights";
import { forgetStoredState, useStoredState } from "@/hooks/stored-state";
import type { Provider } from "@/lib/sign-in";
import { SITE_TITLE } from "@/lib/site";
import { BATTLE_KEY, OLD_ASIDE_KEY, STORAGE_PREFIX } from "@/lib/storage";
import { cn } from "@/lib/utils";
import type { AttackingWeapon, Situation } from "@/simulation/types";
import { Attacker } from "./attacker";
import { Defender } from "./defender";
import { Fold } from "./fold";
import { FoldedPanel } from "./folded-panel";
import { MobileMenu } from "./mobile-menu";
import { PanelSections } from "./panel-section";
import { SavedFightsMenu } from "./saved-fights";
import { ShareButton } from "./share-button";
import { UnitBrowser } from "./unit-browser";
import { UnitHeader, UnitSetup } from "./unit-header";

const FOLDED_KEY = `${STORAGE_PREFIX}folded`;
const SECTIONS_KEY = `${STORAGE_PREFIX}sections`;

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

/** The widths of the columns. The units share a column on smaller screens. */
const PANEL_WIDTH = "clamp(18rem,22vw,28rem)";
const SIDEBAR_WIDTH = "clamp(20rem,22vw,28rem)";
const FOLDED_WIDTH = "3.5rem";

const COLUMN = "wide:sticky wide:top-14 wide:h-[calc(100dvh-3.5rem)]";
/** Keeps room for the scrollbar, so that nothing moves sideways when a section opens. */
const PANEL = `${COLUMN} p-5 wide:overflow-y-auto wide:[scrollbar-gutter:stable]`;
/** Smaller screens keep the line at the top of a folded panel, in the same place. */
const FOLDED_PANEL = `${COLUMN} max-lg:p-5`;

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

interface BattleSimulatorProps {
	/** The code of the fight in the link that the player opened. */
	shared?: string;
	/** The services that players can sign in with. */
	providers: Provider[];
}

/**
 * The app, which shows the fight that the player left it with, or the one that a link was shared with. The player's
 * own fight is then put aside, so that they can go back to it until they reload the page. A fight that they saved
 * opens in place of their own.
 */
export function BattleSimulator(props: BattleSimulatorProps) {
	return (
		<SavedFightsProvider canSignIn={props.providers.length > 0}>
			<Simulator {...props} />
		</SavedFightsProvider>
	);
}

function Simulator({ shared, providers }: BattleSimulatorProps) {
	const [stored, setBattle] = useStoredState(BATTLE_KEY, EMPTY_BATTLE);
	// Only until the page is reloaded, so that the way back doesn't linger once the player has moved on.
	const [aside, setAside] = useState<Aside>(NOTHING_ASIDE);
	const datasheets = useDatasheets();
	const stratagems = useStratagems();
	const detachments = useDetachmentsById();
	const battle = useMemo(
		() =>
			fitBattle(stored ?? EMPTY_BATTLE, datasheets, stratagems, detachments),
		[stored, datasheets, stratagems, detachments],
	);
	const { attacker, defender, attackType, situation } = battle;
	const facts = getFightFacts(battle);
	const implied = getImplied(battle.stratagems.attacker, attackType);
	const isComplete = Boolean(attacker && defender);
	// The fight and each side of it, described the way that they're saved, which needs the catalogue.
	const described = useMemo(() => {
		if (!isComplete || datasheets.size === 0) return null;
		const describe = (part: Battle) =>
			describeFight(part, datasheets, stratagems, detachments);
		return {
			fight: describe(battle),
			attacker: describe(getSide(battle, "attacker")),
			defender: describe(getSide(battle, "defender")),
		};
	}, [isComplete, battle, datasheets, stratagems, detachments]);
	const [shownFight, forgetFight] = useShownFight(
		"fight",
		described?.fight ?? null,
	);
	const [shownAttacker, forgetAttacker] = useShownFight(
		"attacker",
		described?.attacker ?? null,
	);
	const [shownDefender, forgetDefender] = useShownFight(
		"defender",
		described?.defender ?? null,
	);
	const [storedSections, setSections] = useStoredState(
		SECTIONS_KEY,
		FIRST_SECTIONS,
	);
	const sections = storedSections ?? FIRST_SECTIONS;
	const changeSections = (side: Side, changed: Sections) =>
		setSections({ ...sections, [side]: changed });
	/** Shows another fight than the one that the player was changing. */
	const showFight = (opened: Battle) => {
		setBattle(opened);
		setSections(FIRST_SECTIONS);
	};
	// Once the fight that the player left the app with has been read, so that it doesn't replace the shared one.
	const [sharing, setSharing] = useSharedFight(
		shared,
		stored &&
			((opened: Battle) => {
				setAside(openLink(stored, opened));
				// The player didn't make the changes to a fight that someone else shared.
				forgetFight();
				forgetAttacker();
				forgetDefender();
				showFight(opened);
			}),
		datasheets,
		stratagems,
		detachments,
	);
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
	const openSavedFight = (saved: SavedFight) => {
		const opened = stored && rebuildSaved(saved);
		if (!opened) return false;
		setAside(openSaved(stored, aside));
		showFight(opened);
		return true;
	};
	/** Puts a saved unit on its side, with everything that was chosen for it. The other side stays as it is. */
	const openSavedUnit = (side: Side, saved: SavedFight) => {
		const opened = stored && rebuildSaved(saved);
		if (!opened) return false;
		setBattle(replaceSide(battle, opened, side));
		changeSections(side, {});
		return true;
	};
	const goBackToAside = () => {
		const swapped = stored && goBack(stored, aside);
		if (!swapped) return;
		showFight(swapped[0]);
		setAside(swapped[1]);
	};
	const isOpening = sharing === "opening";
	const { analysis, isFailed } = useAnalysis(battle);
	const colors = useColors(battle, facts);
	const [storedFolded, setFolded] = useStoredState(FOLDED_KEY, getFirstFolded);
	const folded = storedFolded ?? NOT_FOLDED;
	const isAllFolded = folded.attacker && folded.defender;
	// Panels fold smoothly once the player folds one, but not when the page opens with them folded.
	const [isFoldAnimated, setFoldAnimated] = useState(false);
	const fold = (side: keyof Folded, isFolded: boolean) => {
		setFoldAnimated(true);
		setFolded({ ...folded, [side]: isFolded });
	};

	const change = (changes: Partial<Battle>) =>
		setBattle({ ...battle, ...changes });
	/**
	 * A new unit starts without a stratagem, and with the same sections open as every unit, but one that a character
	 * joins is still the same unit.
	 */
	const changeUnit = (
		side: Side,
		unit: BattleUnit,
		changes: Partial<Battle> = {},
	) => {
		const main = battle[side]?.parts[0]?.id;
		const isNew = !unit.parts.some(({ id }) => id === main);
		change({
			[side]: unit,
			...(isNew && { stratagems: { ...battle.stratagems, [side]: null } }),
			...changes,
		});
		if (isNew) changeSections(side, {});
	};
	const changeAttacker = (unit: BattleUnit) => {
		const isSameUnit = unit.parts[0]?.id === attacker?.parts[0]?.id;
		changeUnit("attacker", unit, {
			attackType: isSameUnit ? attackType : getAttackType(unit),
		});
	};
	const changeDefender = (unit: BattleUnit) => changeUnit("defender", unit);
	const changeStratagem = (side: Side, used: BattleStratagem | null) =>
		change({ stratagems: { ...battle.stratagems, [side]: used } });
	/** The army can then only use core stratagems and those of its detachments. */
	const changeDetachments = (side: Side, chosen: BattleDetachment[]) => {
		const used = battle.stratagems[side];
		const isUsable =
			!used ||
			isCore(used) ||
			chosen.length === 0 ||
			chosen.some(({ id }) => id === used.detachment);
		change({
			detachments: { ...battle.detachments, [side]: chosen },
			...(!isUsable && { stratagems: { ...battle.stratagems, [side]: null } }),
		});
	};
	/** The armies go with their units, but the stratagems are for the other side of the fight. */
	const swapSides = () => {
		if (!attacker || !defender) return;
		change({
			attacker: defender,
			defender: attacker,
			attackType: getAttackType(defender, attackType),
			situation: NO_SITUATION,
			stratagems: NO_STRATAGEMS,
			detachments: {
				attacker: battle.detachments.defender,
				defender: battle.detachments.attacker,
			},
		});
	};

	const backLabel = aside.isShared
		? "Back to shared fight"
		: "Back to your fight";
	const shareProps = { battle, datasheets, stratagems, detachments };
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
	const getSavedUnitsProps = (side: Side, shown: ShownFight) => ({
		...getSavedProps(side, getSide(battle, side)),
		...shown,
		onOpen: (saved: SavedFight) => openSavedUnit(side, saved),
	});

	/** The side that the player chooses a unit for, until both have one. */
	const choosing = attacker ? "defender" : "attacker";
	const header = useRef<HTMLElement>(null);
	useHideOnScrollDown(header);

	return (
		// The script in the layout marks a remembered fight before the page is shown. The page then waits for the fight
		// instead of flashing the first page, and without one it shows at once.
		<div
			className={cn(
				"transition-opacity duration-300",
				!stored && "in-data-saved:opacity-0",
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
				{!isOpening && (
					<>
						<div className="col-start-1 row-start-1 justify-self-start md:hidden">
							<MobileMenu
								back={
									aside.battle && {
										label: backLabel,
										title: getFightName(aside.battle),
										onBack: goBackToAside,
									}
								}
								onSwap={isComplete ? swapSides : null}
								share={isComplete ? shareProps : null}
								savedFights={savedFightsProps}
							/>
						</div>
						<div className="col-start-1 row-start-1 hidden max-w-full min-w-0 justify-self-start md:flex">
							<SavedFightsMenu {...savedFightsProps} />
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
				<h1 className="col-start-2 row-start-1 flex">
					<button
						type="button"
						title="Back to the top"
						onClick={scrollToTop}
						className="flex cursor-pointer rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
					>
						<Logo />
					</button>
				</h1>
				<div className="col-start-3 row-start-1 flex justify-self-end">
					{!isOpening && isComplete && (
						<div className="hidden md:flex">
							<Button variant="ghost" size="sm" onClick={swapSides}>
								<ArrowLeftRight />
								Swap sides
							</Button>
							<ShareButton {...shareProps} />
						</div>
					)}
					<AccountMenu providers={providers} />
				</div>
			</header>
			{sharing === "failed" && (
				<div
					role="alert"
					className="flex items-center justify-between gap-3 border-b py-1 pr-2 pl-5 text-sm text-muted-foreground"
				>
					The fight in this link couldn't be opened.
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Close"
						onClick={() => setSharing("opened")}
					>
						<X />
					</Button>
				</div>
			)}
			{isOpening ? (
				<main className="px-5 pt-10 text-muted-foreground">
					Loading the fight…
				</main>
			) : attacker && defender ? (
				<main
					style={
						{
							"--attacker": folded.attacker ? FOLDED_WIDTH : PANEL_WIDTH,
							"--defender": folded.defender ? FOLDED_WIDTH : PANEL_WIDTH,
							"--sidebar": isAllFolded ? FOLDED_WIDTH : SIDEBAR_WIDTH,
						} as CSSProperties
					}
					className="transition-[grid-template-columns] duration-300 lg:grid lg:grid-cols-[var(--sidebar)_minmax(0,1fr)] wide:grid-cols-[var(--attacker)_minmax(0,1fr)_var(--defender)]"
				>
					<div
						data-scrolls
						className="lg:sticky lg:top-14 lg:flex lg:h-[calc(100dvh-3.5rem)] lg:flex-col lg:overflow-y-auto lg:border-r wide:contents"
					>
						<section
							data-scrolls
							className={cn(
								folded.attacker ? FOLDED_PANEL : PANEL,
								isAllFolded && "lg:flex-1",
								"wide:border-r",
							)}
						>
							{folded.attacker && (
								<FoldedPanel
									side="attacker"
									unit={attacker}
									isNarrow={isAllFolded}
									onUnfold={() => fold("attacker", false)}
								/>
							)}
							<div className={cn(folded.attacker && "lg:hidden")}>
								<UnitHeader
									side="attacker"
									unit={attacker}
									isFolded={folded.attacker}
									details="attacker-details"
									onFold={(isFolded) => fold("attacker", isFolded)}
								/>
								<Fold
									id="attacker-details"
									isFolded={folded.attacker}
									isAnimated={isFoldAnimated}
								>
									<PanelSections
										unit={attacker}
										sections={sections.attacker}
										onChange={(changed) => changeSections("attacker", changed)}
									>
										<UnitSetup
											side="attacker"
											unit={attacker}
											saved={getSavedUnitsProps("attacker", shownAttacker)}
											onChange={changeAttacker}
										/>
										<Attacker
											unit={attacker}
											target={defender}
											attackType={attackType}
											situation={situation}
											facts={facts}
											implied={implied}
											stratagem={battle.stratagems.attacker}
											detachments={battle.detachments.attacker}
											colors={colors}
											onChange={changeAttacker}
											onChangeType={(type) => change({ attackType: type })}
											onChangeSituation={(changed) =>
												change({ situation: changed })
											}
											onChangeStratagem={(used) =>
												changeStratagem("attacker", used)
											}
											onChangeDetachments={(chosen) =>
												changeDetachments("attacker", chosen)
											}
										/>
									</PanelSections>
								</Fold>
							</div>
						</section>
						<section
							data-scrolls
							className={cn(
								folded.defender ? FOLDED_PANEL : PANEL,
								isAllFolded && "lg:flex-1",
								"border-t wide:order-last wide:border-t-0 wide:border-l",
							)}
						>
							{folded.defender && (
								<FoldedPanel
									side="defender"
									unit={defender}
									isNarrow={isAllFolded}
									onUnfold={() => fold("defender", false)}
								/>
							)}
							<div className={cn(folded.defender && "lg:hidden")}>
								<UnitHeader
									side="defender"
									unit={defender}
									isFolded={folded.defender}
									details="defender-details"
									onFold={(isFolded) => fold("defender", isFolded)}
								/>
								<Fold
									id="defender-details"
									isFolded={folded.defender}
									isAnimated={isFoldAnimated}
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
											onChange={changeDefender}
										/>
										<Defender
											unit={defender}
											attackType={attackType}
											situation={situation}
											facts={facts}
											implied={implied}
											stratagem={battle.stratagems.defender}
											detachments={battle.detachments.defender}
											onChange={changeDefender}
											onChangeSituation={(changed) =>
												change({ situation: changed })
											}
											onChangeStratagem={(used) =>
												changeStratagem("defender", used)
											}
											onChangeDetachments={(chosen) =>
												changeDetachments("defender", chosen)
											}
										/>
									</PanelSections>
								</Fold>
							</div>
						</section>
					</div>
					<section className="flex flex-col lg:min-h-[calc(100dvh-3.5rem)]">
						<h2 className="sr-only">Result</h2>
						{isFailed ? (
							<p className="p-5 text-muted-foreground">
								Something in this fight can't be simulated. Try changing the
								last thing you changed.
							</p>
						) : analysis ? (
							<Results
								analysis={analysis}
								colors={colors}
								isOutdated={analysis.battle !== battle}
							/>
						) : (
							<p className="p-5 text-muted-foreground">
								{facts.attackerEngaged || facts.targetEngaged
									? `Nothing can shoot while the ${facts.attackerEngaged ? "attacker" : "target"} is engaged.`
									: "Add at least one weapon and one model to see the result."}
							</p>
						)}
						{/* The page ends in this column, so the lines of the columns next to it reach the bottom. */}
						<Footer className="mx-3 mt-auto px-5" />
					</section>
				</main>
			) : (
				<main className="flex min-h-[calc(100dvh-3.5rem)] flex-col px-5 pt-10">
					<div className="mb-6 space-y-3">
						<hgroup className="space-y-3">
							<h2 className="text-4xl font-bold [font-stretch:115%]">
								{attacker
									? `Who does ${attacker.parts[0]?.name} attack?`
									: "Who attacks?"}
							</h2>
							{!attacker && (
								<p className="text-pretty text-muted-foreground">
									Pick two Warhammer 40,000 units, and Cogitator plays out their
									fight 10,000 times to show how it usually ends.
								</p>
							)}
						</hgroup>
						{attacker && (
							<Button
								variant="ghost"
								size="sm"
								onClick={() => setBattle(EMPTY_BATTLE)}
								className="-ml-2.5 text-muted-foreground"
							>
								<ArrowLeft />
								Change the attacker
							</Button>
						)}
					</div>
					<UnitBrowser
						key={choosing}
						side={choosing}
						onSelect={(unit) => {
							if (attacker) changeDefender(unit);
							else changeAttacker(unit);
							// The next page starts at its top, wherever the unit was in the list.
							window.scrollTo({ top: 0 });
						}}
						onOpenSaved={(saved) => {
							openSavedUnit(choosing, saved);
							window.scrollTo({ top: 0 });
						}}
						className="rounded-xl bg-card"
					/>
					<Footer className="mt-auto border-t-0 pt-16" />
				</main>
			)}
		</div>
	);
}

type Sharing = "opening" | "opened" | "failed";

/**
 * Opens the fight of a link once the catalogue has loaded, in place of the saved one. The address is then
 * the app's own again, so that reloading the page keeps what the player has changed since.
 */
function useSharedFight(
	code: string | undefined,
	open: ((battle: Battle) => void) | null,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
	detachments: ReadonlyMap<string, Detachment>,
) {
	const { isError } = useCatalogue();
	const [sharing, setSharing] = useState<Sharing>(code ? "opening" : "opened");
	const isStarted = useRef(false);

	useEffect(() => {
		if (!code || !open || isStarted.current) return;
		if (datasheets.size === 0 && !isError) return;

		isStarted.current = true;
		openFight(code, datasheets, stratagems, detachments)
			.then((battle) => {
				open(battle);
				setSharing("opened");
			})
			.catch(() => setSharing("failed"))
			.finally(() => {
				window.history.replaceState(null, "", "/");
				// The title named the shared fight, which the player can change from now on.
				document.title = SITE_TITLE;
			});
	}, [code, open, datasheets, stratagems, detachments, isError]);

	return [sharing, setSharing] as const;
}

/** Gives each attacking weapon a colour that it keeps for as long as it's used, and rules like Explosives too. */
function useColors(
	{ attacker, attackType, stratagems, detachments }: Battle,
	facts: Situation,
): ColorSlots {
	const [slots, setSlots] = useState<ColorSlots>([]);

	const unit =
		attacker &&
		addStratagem(
			addRules(attacker, detachments.attacker),
			stratagems.attacker,
			"attacker",
			attackType,
		);
	const weapons = unit ? getAttackingWeapons(unit, attackType, facts) : [];
	const isWeapon = ({ mortalWounds }: AttackingWeapon) => !mortalWounds;
	// The weapons come first, so that they have the same colours without the rules that inflict mortal wounds.
	const assigned = assignColors(
		slots,
		[
			...weapons.filter(isWeapon),
			...weapons.filter((weapon) => !isWeapon(weapon)),
		].map(({ id }) => id),
	);
	if (assigned.some((id, index) => id !== slots[index])) setSlots(assigned);

	return assigned;
}
