import { isForgetful } from "@/lib/forgetful";
import { cn } from "@/lib/utils";

interface ForgetfulNoteProps {
	/** Whether players can sign in, which keeps what they saved. */
	canSignIn: boolean;
	className?: string;
}

/** Says that the browser doesn't keep what's saved in it for long, below what's saved there. Most browsers do. */
export function ForgetfulNote({ canSignIn, className }: ForgetfulNoteProps) {
	if (!isForgetful()) return null;
	return (
		<p className={cn("text-xs text-pretty text-muted-foreground", className)}>
			Your browser may delete these after 7 days without a visit.
			{canSignIn && " Sign in to keep them."}
		</p>
	);
}
