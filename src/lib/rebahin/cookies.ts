import { randomUUID } from "node:crypto";

interface CookieJar {
  cookies: Map<string, string>;
  expires: number;
}

const jars = new Map<string, CookieJar>();
const JAR_TTL = 60 * 60_000;

export function createSid(): string {
  return randomUUID().replace(/-/g, "");
}

function prune(): void {
  const now = Date.now();
  for (const [sid, jar] of jars) {
    if (jar.expires <= now) jars.delete(sid);
  }
}

/** Store Set-Cookie headers from an upstream playlist response. */
export function storeResponseCookies(sid: string, headers: Headers): void {
  const setCookies =
    typeof headers.getSetCookie === "function"
      ? headers.getSetCookie()
      : headers.get("set-cookie")
        ? [headers.get("set-cookie") as string]
        : [];
  if (!setCookies.length) return;
  prune();
  let jar = jars.get(sid);
  if (!jar) {
    jar = { cookies: new Map(), expires: Date.now() + JAR_TTL };
    jars.set(sid, jar);
  }
  for (const cookie of setCookies) {
    const pair = cookie.split(";")[0];
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (name) jar.cookies.set(name, value);
  }
  jar.expires = Date.now() + JAR_TTL;
}

export function cookieHeaderFor(sid: string | null | undefined): string | undefined {
  if (!sid) return undefined;
  const jar = jars.get(sid);
  if (!jar || jar.expires <= Date.now()) return undefined;
  if (!jar.cookies.size) return undefined;
  return Array.from(jar.cookies.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
}
