import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/auth";

const notFound = () => new Response(null, { status: 404 });

/** Signs players in and out, and tells the app who's signed in, once there's a service to sign in with. */
export const { GET, POST } = auth
	? toNextJsHandler(auth)
	: { GET: notFound, POST: notFound };
