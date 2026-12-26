"use client";

import { LoaderCircle, LogIn, LogOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LegalLinks } from "@/components/page-links";
import { SIGN_IN_FAILED, SignInButtons } from "@/components/sign-in-buttons";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { TEXT_LINK } from "@/components/ui/text-link";
import { useSession } from "@/hooks/session";
import { authClient } from "@/lib/auth-client";
import type { Provider } from "@/lib/sign-in";
import { cn } from "@/lib/utils";

/** What went wrong, by the code that the app gets back when a service couldn't sign the player in. */
const PROBLEMS: Partial<Record<string, string>> = {
	account_not_linked:
		"This email already has an account. Sign in with the service you used before.",
	email_not_found: "This account has no email address. Try another service.",
};
/** The player chose not to sign in, so there's nothing to tell them. */
const CANCELLED = "access_denied";

/** Marks the address that a player comes back to when they signed in again to delete their account. */
const DELETING = "delete-account";
/** What the app gets back when the player signed in too long ago to delete their account. */
const STALE = "SESSION_EXPIRED";

interface AccountMenuProps {
	providers: Provider[];
}

/** Lets players sign in with one of the services that the app offers, and out again. Without one, there's no menu. */
export function AccountMenu({ providers }: AccountMenuProps) {
	// Asking who's signed in only makes sense once there's a way to sign in.
	return providers.length > 0 ? <Account providers={providers} /> : null;
}

function Account({ providers }: AccountMenuProps) {
	// Without a connection, the player who was signed in last, who can only sign out or delete their account with one.
	const { session, isPending, isRemembered } = useSession();
	const [isOpen, setOpen] = useState(false);
	const [problem, setProblem] = useState<string | null>(null);
	const [isDeleteOpen, setDeleteOpen] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);

	// A service that couldn't sign the player in sends them back with what went wrong. One that signed them in again
	// so that they can delete their account sends them back to do it.
	useEffect(() => {
		const url = new URL(window.location.href);
		const code = url.searchParams.get("error");
		const isBackToDelete = url.searchParams.has(DELETING);
		if (!code && !isBackToDelete) return;
		for (const name of ["error", "error_description", DELETING]) {
			url.searchParams.delete(name);
		}
		// Next.js has its own state there, without which it would load the page again once the player goes back to it.
		window.history.replaceState(window.history.state, "", url);
		setDeleteOpen(isBackToDelete);
		if (!code || code === CANCELLED) return;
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
			<>
				<Popover open={isOpen} onOpenChange={toggle}>
					<PopoverTrigger asChild>
						<Button
							ref={trigger}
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
							<p className="truncate text-sm text-muted-foreground">{email}</p>
						</div>
						<Button
							variant="outline"
							size="sm"
							disabled={isRemembered}
							className="w-full"
							onClick={signOut}
						>
							<LogOut />
							Sign out
						</Button>
						<div className="flex justify-between gap-x-4 text-xs text-muted-foreground">
							<LegalLinks isNewTab />
							<button
								type="button"
								disabled={isRemembered}
								onClick={() => {
									setOpen(false);
									setDeleteOpen(true);
								}}
								className={cn(
									TEXT_LINK,
									"cursor-pointer disabled:pointer-events-none disabled:opacity-50",
								)}
							>
								Delete account
							</button>
						</div>
					</PopoverContent>
				</Popover>
				<Dialog open={isDeleteOpen} onOpenChange={setDeleteOpen}>
					<DialogContent
						className="bg-popover sm:max-w-sm"
						// The menu that it was opened from is gone, so the player goes on from the button that opens the menu.
						onCloseAutoFocus={(event) => {
							event.preventDefault();
							trigger.current?.focus();
						}}
					>
						{/* Made again each time that the dialog opens, so that it starts over. */}
						<DeleteAccount
							email={email}
							providers={providers}
							onDeleted={() => setDeleteOpen(false)}
						/>
					</DialogContent>
				</Dialog>
			</>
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
					<p role="alert" className="text-sm text-muted-foreground">
						{problem}
					</p>
				)}
				<SignInButtons providers={providers} onStart={() => setProblem(null)} />
				<div className="flex justify-center text-xs text-muted-foreground">
					<LegalLinks isNewTab />
				</div>
			</PopoverContent>
		</Popover>
	);
}

interface DeleteAccountProps {
	email: string;
	providers: Provider[];
	onDeleted: () => void;
}

/**
 * Asks the player whether to delete their account and everything saved in it. A player who signed in more than a
 * day ago signs in again first, and comes back to be asked again.
 */
function DeleteAccount({ email, providers, onDeleted }: DeleteAccountProps) {
	const [isDeleting, setDeleting] = useState(false);
	const [isFailed, setFailed] = useState(false);
	/** The services to sign in with again, once it turns out that the player has to. */
	const [again, setAgain] = useState<Provider[] | null>(null);

	async function deleteAccount() {
		setDeleting(true);
		setFailed(false);
		const problem = await authClient.deleteUser().then(
			({ error }) => (error ? (error.code ?? "") : null),
			() => "",
		);
		// The player is signed out with it, which takes the menu away.
		if (problem === null) return onDeleted();
		if (problem === STALE) setAgain(await getOwnProviders(providers));
		else setFailed(true);
		setDeleting(false);
	}

	if (again) {
		return (
			<>
				<DialogHeader>
					<DialogTitle>Sign in again</DialogTitle>
					<DialogDescription>
						To make sure that it's you, sign in again first. You'll come back
						here to delete your account.
					</DialogDescription>
				</DialogHeader>
				<SignInButtons
					providers={again}
					callbackURL={`/?${DELETING}`}
					// Someone who signs in with another account by mistake isn't asked to delete that one.
					newUserCallbackURL="/"
				/>
			</>
		);
	}

	return (
		<>
			<DialogHeader>
				<DialogTitle>Delete your account?</DialogTitle>
				<DialogDescription>
					{"Your account, "}
					<span className="[overflow-wrap:anywhere] text-foreground">
						{email}
					</span>
					, and everything saved in it will be gone for good.
				</DialogDescription>
			</DialogHeader>
			{isFailed && (
				<p role="alert" className="text-sm text-muted-foreground">
					Deleting your account didn't work. Try again.
				</p>
			)}
			<DialogFooter>
				<DialogClose asChild>
					<Button variant="outline">Cancel</Button>
				</DialogClose>
				<Button disabled={isDeleting} onClick={deleteAccount}>
					{isDeleting && <LoaderCircle className="animate-spin" />}
					Delete account
				</Button>
			</DialogFooter>
		</>
	);
}

/** The services that the player's account signs in with, or all of them if the app can't find out. */
async function getOwnProviders(providers: Provider[]): Promise<Provider[]> {
	const accounts = await authClient.listAccounts().then(
		({ data }) => data ?? [],
		() => [],
	);
	const own = providers.filter((provider) =>
		accounts.some(({ providerId }) => providerId === provider),
	);
	return own.length > 0 ? own : providers;
}

/** The picture that the service has of the player, or the first letter of their name if it has none or it's gone. */
function Avatar({ name, image }: { name: string; image?: string | null }) {
	const [isBroken, setBroken] = useState(false);

	if (image && !isBroken) {
		return (
			// biome-ignore lint/performance/noImgElement: the pictures are on the services' own servers, which Next.js would have to be told about to resize them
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
		<span className="flex size-6 items-center justify-center rounded-full bg-muted text-xs font-medium">
			{name.charAt(0).toUpperCase()}
		</span>
	);
}
