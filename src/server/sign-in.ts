import "server-only";

import { env } from "@/env";
import { PROVIDERS, type Provider } from "@/lib/sign-in";

/** The client id and secret that each service gave the app. */
const CREDENTIALS: Record<Provider, [string | undefined, string | undefined]> =
	{
		google: [env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET],
		discord: [env.DISCORD_CLIENT_ID, env.DISCORD_CLIENT_SECRET],
	};

/**
 * The services that players can sign in with: those that the app has the credentials of. In production, signing in
 * also needs the secret that signs its cookies.
 */
export function getProviders(): Provider[] {
	if (env.NODE_ENV === "production" && !env.BETTER_AUTH_SECRET) return [];
	return PROVIDERS.filter((provider) => getCredentials(provider));
}

export function getCredentials(
	provider: Provider,
): { clientId: string; clientSecret: string } | undefined {
	const [clientId, clientSecret] = CREDENTIALS[provider];
	return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}
