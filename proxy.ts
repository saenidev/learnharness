import { NextResponse, type NextRequest } from "next/server";
import { apiRequestRefusal } from "./src/server/desktop-access.ts";
import { hostAllowed } from "./src/server/host-gate.ts";

/** The Host gate applies to every path (pages too); the API policy to every
 * API method, including SSE and spending/settings routes. The one streamed
 * document route enforces the identical all-method request policy inside its
 * handler, avoiding Next's silently truncated Proxy body clone.
 * No public callback or worker bypass: legitimate self-HTTP still needs the capability. */
export async function proxy(request: NextRequest) {
	if (!(await hostAllowed(request.headers.get("host")))) {
		return NextResponse.json(
			{ error: "This host is not in LH_ALLOWED_HOSTS or a Tailscale name of this machine." },
			{ status: 421, headers: { "Cache-Control": "no-store" } },
		);
	}
	const { pathname } = request.nextUrl;
	const refusal = pathname === "/api" || pathname.startsWith("/api/") ? apiRequestRefusal(request) : undefined;
	if (refusal) {
		return NextResponse.json(
			{ error: refusal },
			{ status: 403, headers: { "Cache-Control": "no-store" } },
		);
	}
	return NextResponse.next();
}

export const config = {
	// Everything but static assets and the exact streamed document endpoint
	// (not the documents subtree or other plugin routes). Must remain a static literal.
	matcher: "/((?!_next/static|_next/image|api/plugins/[^/]+/documents/markdown/?$).*)",
};
