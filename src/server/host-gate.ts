import { execFile } from "node:child_process";

/** Serving beyond 127.0.0.1 (the phone, over the tailnet): the app has no user
 * auth, so a page on any site could reach it by rebinding its own DNS name to
 * this address. Such a request still names that site in its Host header, so
 * only listed hostnames are answered, plus this machine's current Tailscale
 * names (full MagicDNS name and its short first label), read from
 * `tailscale status --json` and re-read every 30 s so a rename needs no
 * restart. Unset, nothing changes (desktop, dev). */
export async function hostAllowed(
	host: string | null,
	env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
	const allowed = env.LH_ALLOWED_HOSTS?.split(",").map((name) => name.trim().toLowerCase()).filter(Boolean);
	if (!allowed?.length) return true;
	if (!host) return false;
	const name = host.toLowerCase().replace(/:\d+$/, "");
	if (allowed.includes(name)) return true;
	return (await tailnetNames()).includes(name);
}

const TAILNET_TTL_MS = 30_000;
let tailnetCache: { at: number; names: Promise<string[]> } | undefined;
let lastTailnetNames: string[] = [];

/** This machine's own Tailscale names; empty when Tailscale cannot answer. */
function tailnetNames(): Promise<string[]> {
	const now = Date.now();
	if (!tailnetCache || now - tailnetCache.at > TAILNET_TTL_MS) {
		const names = readTailnetNames();
		void names.then((resolved) => { lastTailnetNames = resolved; });
		tailnetCache = { at: now, names };
	}
	return tailnetCache.names;
}

/** The Tailscale names last read by hostAllowed, for the synchronous API host
 * check (browserHostAllowed). Proxy awaits hostAllowed first on every request,
 * so this is current wherever that check runs after it. */
export function knownTailnetNames(): readonly string[] {
	return lastTailnetNames;
}

async function readTailnetNames(): Promise<string[]> {
	for (const cli of ["tailscale", "/Applications/Tailscale.app/Contents/MacOS/Tailscale"]) {
		const stdout = await new Promise<string | null>((resolve) =>
			execFile(cli, ["status", "--json"], { timeout: 3000 }, (error, out) => resolve(error ? null : out)),
		);
		if (stdout === null) continue;
		try {
			const full = String(JSON.parse(stdout)?.Self?.DNSName ?? "").toLowerCase().replace(/\.$/, "");
			return full ? [full, full.split(".")[0] ?? full] : [];
		} catch {
			return [];
		}
	}
	return [];
}
