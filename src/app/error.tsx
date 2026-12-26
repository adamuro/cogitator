"use client";

import { Failure } from "@/components/failure";

/**
 * Shown when a page crashes. The app has a page of its own for that, where players can report it, and this one is there
 * in case that crashes too. Every page loads it, so it only has what it needs.
 */
export default function ErrorPage() {
	return <Failure />;
}
