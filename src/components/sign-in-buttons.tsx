"use client";

import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { ProviderIcon } from "@/components/provider-icon";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { PROVIDER_NAMES, type Provider } from "@/lib/sign-in";

export const SIGN_IN_FAILED = "Signing in didn't work. Try again.";

interface SignInButtonsProps {
	providers: Provider[];
	/** Where the service sends the player back to once they're signed in. */
	callbackURL?: string;
	/** Where it sends them back to instead if it only just made their account. */
	newUserCallbackURL?: string;
	/** Called just before the player goes to the service. */
	onStart?: () => void;
}

/** A button for each service that players can sign in with, which also makes them an account the first time. */
export function SignInButtons({
	providers,
	callbackURL = "/",
	newUserCallbackURL,
	onStart,
}: SignInButtonsProps) {
	const [signingIn, setSigningIn] = useState<Provider | null>(null);
	const [isFailed, setFailed] = useState(false);

	// Going back from the service shows the page as it was left, while it was still signing in.
	useEffect(() => {
		const reset = (event: PageTransitionEvent) => {
			if (event.persisted) setSigningIn(null);
		};
		window.addEventListener("pageshow", reset);
		return () => window.removeEventListener("pageshow", reset);
	}, []);

	async function signIn(provider: Provider) {
		setSigningIn(provider);
		setFailed(false);
		onStart?.();
		const result = await authClient.signIn
			.social({ provider, callbackURL, newUserCallbackURL })
			.catch(() => null);
		// Otherwise the browser is on its way to the service.
		if (!result || result.error) {
			setSigningIn(null);
			setFailed(true);
		}
	}

	return (
		<div className="grid gap-2">
			{providers.map((provider) => (
				<Button
					key={provider}
					variant="outline"
					disabled={signingIn !== null}
					onClick={() => signIn(provider)}
				>
					{signingIn === provider ? (
						<LoaderCircle className="animate-spin" />
					) : (
						<ProviderIcon provider={provider} />
					)}
					Continue with {PROVIDER_NAMES[provider]}
				</Button>
			))}
			{isFailed && (
				<p role="alert" className="text-sm text-muted-foreground">
					{SIGN_IN_FAILED}
				</p>
			)}
		</div>
	);
}
