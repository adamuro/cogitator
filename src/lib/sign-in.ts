/** The services that players can sign in with, in the order that they're offered. */
export const PROVIDERS = ["google", "discord"] as const;

export type Provider = (typeof PROVIDERS)[number];

export const PROVIDER_NAMES: Record<Provider, string> = {
	google: "Google",
	discord: "Discord",
};
