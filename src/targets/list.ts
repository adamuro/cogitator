/** A unit with a page of the best units against it. */
export interface TargetChoice {
	/** The end of the address of its page, which has to stay the same, since other sites can link to it. */
	slug: string;
	/** Its datasheet. */
	id: string;
	/** What goes before its name in a sentence. Left out for names that need nothing, such as "Boyz" or "Mortarion". */
	article?: "a" | "an" | "the";
}

/**
 * The units that have a page: those that players meet often and find hard to destroy, and some of every other kind,
 * such as a squad in power armour or a horde.
 */
export const TARGETS: TargetChoice[] = [
	// Adepta Sororitas
	{ slug: "castigator", id: "000002484", article: "a" },
	{ slug: "morvenn-vahl", id: "000002479" },
	{ slug: "paragon-warsuits", id: "000002483" },
	// Adeptus Custodes
	{ slug: "allarus-custodians", id: "000001453" },
	{ slug: "caladius-grav-tank", id: "000001460", article: "a" },
	{ slug: "custodian-guard-sodality", id: "000004251", article: "a" },
	// Adeptus Mechanicus
	{ slug: "kastelan-robots", id: "000000845" },
	{ slug: "onager-dunecrawler", id: "000000854", article: "an" },
	// Aeldari
	{ slug: "avatar-of-khaine", id: "000000581", article: "the" },
	{ slug: "fire-prism", id: "000000610", article: "a" },
	{ slug: "wraithguard", id: "000000597" },
	{ slug: "wraithknight", id: "000000614", article: "a" },
	{ slug: "wraithlord", id: "000000613", article: "a" },
	// Astra Militarum
	{ slug: "baneblade", id: "000000702", article: "a" },
	{ slug: "bullgryn-squad", id: "000000723", article: "a" },
	{ slug: "leman-russ-battle-tank", id: "000000700", article: "a" },
	{ slug: "rogal-dorn-battle-tank", id: "000002617", article: "a" },
	// Black Templars
	{ slug: "sword-brethren-squad", id: "000002798", article: "a" },
	// Blood Angels
	{ slug: "death-company-marines", id: "000001997" },
	{ slug: "sanguinary-guard", id: "000000165" },
	// Chaos Daemons
	{ slug: "belakor", id: "000001148" },
	{ slug: "bloodthirster", id: "000002582", article: "a" },
	{ slug: "great-unclean-one", id: "000001130", article: "a" },
	{ slug: "keeper-of-secrets", id: "000001137", article: "a" },
	{ slug: "lord-of-change", id: "000001120", article: "a" },
	{ slug: "skarbrand", id: "000001105" },
	// Chaos Knights
	{ slug: "knight-abominant", id: "000002567", article: "a" },
	{ slug: "war-dog-karnivore", id: "000002564", article: "a" },
	// Chaos Space Marines
	{ slug: "abaddon-the-despoiler", id: "000000924" },
	{ slug: "chaos-terminator-squad", id: "000000947", article: "a" },
	{ slug: "defiler", id: "000000969", article: "a" },
	{ slug: "vashtorr-the-arkifane", id: "000002679" },
	// Dark Angels
	{ slug: "deathwing-knights", id: "000000231" },
	{ slug: "lion-eljonson", id: "000002682" },
	// Death Guard
	{ slug: "deathshroud-terminators", id: "000001371" },
	{ slug: "mortarion", id: "000001377" },
	{ slug: "plague-marines", id: "000001044" },
	{ slug: "plagueburst-crawler", id: "000001376", article: "a" },
	// Drukhari
	{ slug: "ravager", id: "000000665", article: "a" },
	{ slug: "talos", id: "000000663", article: "a" },
	// Emperor's Children
	{ slug: "fulgrim", id: "000004077" },
	{ slug: "noise-marines", id: "000004088" },
	// Genestealer Cults
	{ slug: "aberrants", id: "000000514" },
	// Grey Knights
	{ slug: "nemesis-dreadknight", id: "000000389", article: "a" },
	{ slug: "paladin-squad", id: "000000384", article: "a" },
	// Imperial Knights
	{ slug: "armiger-warglaive", id: "000001482", article: "an" },
	{ slug: "canis-rex", id: "000001484" },
	{ slug: "knight-castellan", id: "000001485", article: "a" },
	{ slug: "knight-crusader", id: "000000859", article: "a" },
	// Leagues of Votann
	{ slug: "einhyr-hearthguard", id: "000002599" },
	{ slug: "hekaton-land-fortress", id: "000002604", article: "a" },
	// Necrons
	{ slug: "canoptek-wraiths", id: "000000546" },
	{ slug: "ctan-shard-of-the-nightbringer", id: "000000541", article: "the" },
	{ slug: "ctan-shard-of-the-void-dragon", id: "000002357", article: "the" },
	{ slug: "doomsday-ark", id: "000000554", article: "a" },
	{ slug: "monolith", id: "000000552", article: "a" },
	{ slug: "necron-warriors", id: "000000534" },
	{ slug: "the-silent-king", id: "000002360" },
	// Orks
	{ slug: "battlewagon", id: "000000039", article: "a" },
	{ slug: "boyz", id: "000000016" },
	{ slug: "deff-dread", id: "000000040", article: "a" },
	{ slug: "ghazghkull-thraka", id: "000000008" },
	{ slug: "gorkanaut", id: "000000043", article: "a" },
	{ slug: "meganobz", id: "000000024" },
	// Space Marines
	{ slug: "bladeguard-veteran-squad", id: "000000071", article: "a" },
	{ slug: "gladiator-lancer", id: "000002705", article: "a" },
	{ slug: "intercessor-squad", id: "000001157", article: "an" },
	{ slug: "land-raider", id: "000000065", article: "a" },
	{ slug: "redemptor-dreadnought", id: "000002717", article: "a" },
	{ slug: "repulsor-executioner", id: "000002722", article: "a" },
	{ slug: "roboute-guilliman", id: "000000138" },
	{ slug: "terminator-squad", id: "000001183", article: "a" },
	// Space Wolves
	{ slug: "logan-grimnar", id: "000000282" },
	{ slug: "thunderwolf-cavalry", id: "000000322" },
	// T'au Empire
	{ slug: "ghostkeel-battlesuit", id: "000000420", article: "a" },
	{ slug: "hammerhead-gunship", id: "000000432", article: "a" },
	{ slug: "riptide-battlesuit", id: "000000421", article: "a" },
	{ slug: "stormsurge", id: "000000434", article: "a" },
	// Thousand Sons
	{ slug: "magnus-the-red", id: "000001031" },
	{ slug: "rubric-marines", id: "000001020" },
	{ slug: "scarab-occult-terminators", id: "000001035" },
	// Tyranids
	{ slug: "carnifexes", id: "000000490" },
	{ slug: "exocrine", id: "000000495", article: "an" },
	{ slug: "genestealers", id: "000000467" },
	{ slug: "hive-tyrant", id: "000000460", article: "a" },
	{ slug: "maleceptor", id: "000000474", article: "a" },
	{ slug: "norn-emissary", id: "000002751", article: "a" },
	{ slug: "the-swarmlord", id: "000000461" },
	{ slug: "tyrannofex", id: "000000496", article: "a" },
	// World Eaters
	{ slug: "angron", id: "000002621" },
	{ slug: "exalted-eightbound", id: "000002631" },
	{ slug: "khorne-berzerkers", id: "000002627" },
];
