import "@/styles/globals.css";

import type { Metadata, Viewport } from "next";
import { Mona_Sans } from "next/font/google";

import { OfflineSupport } from "@/components/offline-support";
import { INSTALL_SCRIPT } from "@/lib/install";
import { SITE_DESCRIPTION, SITE_TITLE, SITE_URL } from "@/lib/site";
import { BATTLE_KEY } from "@/lib/storage";
import {
	DARK_DEVICES,
	LIGHT_DEVICES,
	THEME_BACKGROUNDS,
	THEME_SCRIPT,
} from "@/lib/theme";
import { TRPCReactProvider } from "@/trpc/react";

export const metadata: Metadata = {
	metadataBase: new URL(SITE_URL),
	title: SITE_TITLE,
	description: SITE_DESCRIPTION,
	// Each page names its own address as the original, so that copies, like the one on vercel.app, don't
	// compete with it in search results.
	alternates: { canonical: "./" },
	openGraph: { type: "website", siteName: "Cogitator", url: "./" },
	twitter: { card: "summary_large_image" },
	// An app that's installed on an iPhone colours the bar at the top like the page.
	appleWebApp: { title: "Cogitator", statusBarStyle: "default" },
	// iPhones would turn numbers that look like phone numbers into links, which React doesn't expect on the page.
	formatDetection: { telephone: false },
};

/**
 * Phones colour their address bars like the page, which is light or dark as the device is set, unless the player
 * switched to the other theme.
 */
export const viewport: Viewport = {
	themeColor: [
		{ media: LIGHT_DEVICES, color: THEME_BACKGROUNDS.light },
		{ media: DARK_DEVICES, color: THEME_BACKGROUNDS.dark },
	],
	colorScheme: "light dark",
};

/** Marks the page before it's shown when the app remembers a fight, which the page then waits for. */
const SAVED_FIGHT_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(BATTLE_KEY)}))document.documentElement.dataset.saved=""}catch{}`;

const mona = Mona_Sans({
	subsets: ["latin"],
	axes: ["wdth"],
	variable: "--font-mona",
});

export default function RootLayout({
	children,
}: Readonly<{ children: React.ReactNode }>) {
	return (
		// React doesn't know about the attributes that the scripts add.
		<html lang="en" className={mona.variable} suppressHydrationWarning>
			<head>
				<script
					// biome-ignore lint/security/noDangerouslySetInnerHtml: fixed scripts of our own
					dangerouslySetInnerHTML={{
						__html: SAVED_FIGHT_SCRIPT + THEME_SCRIPT + INSTALL_SCRIPT,
					}}
				/>
			</head>
			<body className="min-h-screen">
				<TRPCReactProvider>{children}</TRPCReactProvider>
				<OfflineSupport />
			</body>
		</html>
	);
}
