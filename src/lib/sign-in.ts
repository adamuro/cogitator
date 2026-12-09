/** The services that players can sign in with, in the order that they're offered. */
export const PROVIDERS = ["google", "discord"] as const;

export type Provider = (typeof PROVIDERS)[number];

export const PROVIDER_NAMES: Record<Provider, string> = {
	google: "Google",
	discord: "Discord",
};

/** How long players stay signed in after their last visit. */
export const SIGNED_IN_DAYS = 30;
