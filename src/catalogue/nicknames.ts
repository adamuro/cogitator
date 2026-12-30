/**
 * What players call units and armies, in the singular, with the names that they mean, or enough of them to find the
 * units. Leave out what the search finds anyway: parts of a name ("gant" for "Termagants"), its first letters ("lrbt"
 * for the "Leman Russ Battle Tank") and words that sound the same ("boys") or are only mistyped.
 */
export const NICKNAMES: Record<string, string[]> = {
	// Armies
	admech: ["Adeptus Mechanicus"],
	craftworld: ["Asuryani"],
	"dark eldar": ["Drukhari"],
	deldar: ["Drukhari"],
	dw: ["Deathwatch", "Deathwing"],
	gsc: ["Genestealer Cults"],
	guardsman: ["Cadian Shock Troops", "Catachan Jungle", "Death Korps"],
	guardsmen: ["Cadian Shock Troops", "Catachan Jungle", "Death Korps"],
	harly: ["Harlequins"],
	ig: ["Astra Militarum"],
	"imperial guard": ["Astra Militarum"],
	"sister of battle": ["Adepta Sororitas"],
	sob: ["Adepta Sororitas"],
	squat: ["Votann"],
	tson: ["Thousand Sons"],

	// Space Marines
	azzy: ["Azrael"],
	bgv: ["Bladeguard Veteran"],
	"bobby g": ["Roboute Guilliman"],
	chappy: ["Chaplain"],
	dc: ["Death Company"],
	dwk: ["Deathwing Knights"],
	gman: ["Roboute Guilliman"],
	gmdk: ["Grand Master in Nemesis Dreadknight"],
	gmndk: ["Grand Master in Nemesis Dreadknight"],
	jpi: ["Assault Intercessors with Jump Packs"],
	libby: ["Librarian"],
	lt: ["Lieutenant"],
	ndk: ["Nemesis Dreadknight"],
	primaris: ["Space Marines"],
	repex: ["Repulsor Executioner"],
	twc: ["Thunderwolf Cavalry"],
	vanvet: ["Vanguard Veteran"],

	// The rest of the Imperium
	"tank commander": ["Leman Russ Commander"],
	tc: ["Leman Russ Commander"],

	// Chaos
	"8bound": ["Eightbound"],
	abby: ["Abaddon"],
	berserk: ["Beserk"],
	bt: ["Bloodthirster"],
	legionaire: ["Legionaries"],
	legionnaire: ["Legionaries"],
	morty: ["Mortarion"],
	pbc: ["Plagueburst Crawler"],

	// Xenos
	bw: ["Battlewagon"],
	dda: ["Doomsday Ark"],
	"fire warrior": ["Strike Team", "Breacher Team"],
	flyrant: ["Winged Hive Tyrant"],
	gaunt: ["Termagants"],
	grot: ["Gretchin"],
	manz: ["Meganobz"],
	szarekh: ["Silent King"],
	tfex: ["Tyrannofex"],
	witch: ["Wyches"],
	wk: ["Wraithknight"],
};
