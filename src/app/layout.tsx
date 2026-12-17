import "@/styles/globals.css";

import type { Metadata, Viewport } from "next";
import { Mona_Sans } from "next/font/google";

import { OfflineSupport } from "@/components/offline-support";
import {
	SITE_BACKGROUND,
	SITE_DESCRIPTION,
	SITE_TITLE,
	SITE_URL,
} from "@/lib/site";
import { BATTLE_KEY } from "@/lib/storage";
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
	// An app that's installed on an iPhone has a black bar at the top, like the page.
	appleWebApp: { title: "Cogitator", statusBarStyle: "black" },
};

/** Phones colour their address bars like the page, which is always dark. */
export const viewport: Viewport = {
	themeColor: SITE_BACKGROUND,
	colorScheme: "dark",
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
		// React doesn't know about the attribute that the script adds.
		<html lang="en" className={mona.variable} suppressHydrationWarning>
			<head>
				<script
					// biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed script of our own
					dangerouslySetInnerHTML={{ __html: SAVED_FIGHT_SCRIPT }}
				/>
			</head>
			<body className="min-h-screen">
				<TRPCReactProvider>{children}</TRPCReactProvider>
				<OfflineSupport />
			</body>
		</html>
	);
}
