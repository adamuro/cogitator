"use client";

import { SIGN_IN_FAILED, SignInButtons } from "@/components/sign-in-buttons";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { authClient } from "@/lib/auth-client";
import type { Provider } from "@/lib/sign-in";
import { LogIn, LogOut } from "lucide-react";
import { useEffect, useState } from "react";

/** What went wrong, by the code that the app gets back when a service couldn't sign the player in. */
const PROBLEMS: Partial<Record<string, string>> = {
	account_not_linked:
		"This email already has an account. Sign in with the service you used before.",
	email_not_found: "This account has no email address. Try another service.",
};
/** The player chose not to sign in, so there's nothing to tell them. */
const CANCELLED = "access_denied";

interface AccountMenuProps {
	providers: Provider[];
}

/** Lets players sign in with one of the services that the app offers, and out again. Without one, there's no menu. */
export function AccountMenu({ providers }: AccountMenuProps) {
	// Asking who's signed in only makes sense once there's a way to sign in.
	return providers.length > 0 ? <Account providers={providers} /> : null;
}

function Account({ providers }: AccountMenuProps) {
	const { data: session, isPending } = authClient.useSession();
	const [isOpen, setOpen] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);

	// A service that couldn't sign the player in sends them back with what went wrong.
	useEffect(() => {
		const url = new URL(window.location.href);
		const code = url.searchParams.get("error");
		if (!code) return;
		url.searchParams.delete("error");
		url.searchParams.delete("error_description");
		window.history.replaceState(null, "", url);
		if (code === CANCELLED) return;
		setProblem(PROBLEMS[code] ?? SIGN_IN_FAILED);
		setOpen(true);
	}, []);

	const toggle = (isOpened: boolean) => {
		setOpen(isOpened);
		if (!isOpened) setProblem(null);
	};

	async function signOut() {
		await authClient.signOut();
		setOpen(false);
	}

	// Until the app knows, it shows neither, so that "Sign in" doesn't flash for a player who is signed in.
	if (isPending) return null;

	if (session) {
		const { name, email, image } = session.user;
		return (
			<Popover open={isOpen} onOpenChange={toggle}>
				<PopoverTrigger asChild>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label="Account"
						title={name || email}
						// Alone next to the logo on phones, with room to be easier to tap.
						className="max-md:size-10"
					>
						<Avatar key={image} name={name || email} image={image} />
					</Button>
				</PopoverTrigger>
				<PopoverContent align="end" className="w-64 space-y-4">
					<div className="min-w-0">
						<p className="truncate font-medium">{name}</p>
						<p className="truncate text-muted-foreground text-sm">{email}</p>
					</div>
					<Button
						variant="outline"
						size="sm"
						className="w-full"
						onClick={signOut}
					>
						<LogOut />
						Sign out
					</Button>
				</PopoverContent>
			</Popover>
		);
	}

	return (
		<Popover open={isOpen} onOpenChange={toggle}>
			<PopoverTrigger asChild>
				{/* Alone next to the logo on phones, with room to be easier to tap. */}
				<Button variant="ghost" size="sm" className="max-md:h-10">
					<LogIn />
					Sign in
				</Button>
			</PopoverTrigger>
			<PopoverContent align="end" className="w-64 space-y-3">
				{problem && (
					<p role="alert" className="text-muted-foreground text-sm">
						{problem}
					</p>
				)}
				<SignInButtons providers={providers} onStart={() => setProblem(null)} />
			</PopoverContent>
		</Popover>
	);
}

/** The picture that the service has of the player, or the first letter of their name if it has none or it's gone. */
function Avatar({ name, image }: { name: string; image?: string | null }) {
	const [isBroken, setBroken] = useState(false);

	if (image && !isBroken) {
		return (
			// The pictures are on the services' own servers, which Next.js would have to be told about to resize them.
			<img
				src={image}
				alt=""
				// Google can refuse its pictures to pages that say that they're on another site.
				referrerPolicy="no-referrer"
				onError={() => setBroken(true)}
				className="size-6 rounded-full"
			/>
		);
	}
	return (
		<span className="flex size-6 items-center justify-center rounded-full bg-muted font-medium text-xs">
			{name.charAt(0).toUpperCase()}
		</span>
	);
}
