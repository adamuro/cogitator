import "@/styles/globals.css";

import type { Metadata } from "next";
import { Mona_Sans } from "next/font/google";

import { TRPCReactProvider } from "@/trpc/react";

export const metadata: Metadata = {
	title: "Cogitator",
	description: "See how your Warhammer 40,000 fights will usually end.",
	icons: [{ rel: "icon", url: "/favicon.ico" }],
};

const mona = Mona_Sans({
	subsets: ["latin"],
	axes: ["wdth"],
	variable: "--font-mona",
});

export default function RootLayout({
	children,
}: Readonly<{ children: React.ReactNode }>) {
	return (
		<html lang="en" className={mona.variable}>
			<body className="min-h-screen">
				<TRPCReactProvider>{children}</TRPCReactProvider>
			</body>
		</html>
	);
}
