const SYMBOL_MAP = ["`", "%", "-", "+", "*", "$", "!", "_", "^", "="] as const;

export interface JuicySource {
  file?: string;
  type?: string;
  labels?: Record<string, string>;
  order?: string;
}

export interface JuicyTrack {
  kind?: string;
  file?: string;
  label?: string;
  srclang?: string;
  default?: boolean;
}

export interface JuicyConfig {
  width?: string;
  image?: string;
  aspectratio?: string;
  sources?: JuicySource;
  tracks?: JuicyTrack[];
  qualityLabels?: Record<string, string>;
}

/**
 * Reverse-engineered decoder for the Odading/JuicyCodes player payload.
 * 1. last 3 chars encode the salt (charCode - 100)
 * 2. base64url decode the body -> symbols
 * 3. symbols map to digits, 4 digits per char
 * 4. charCode = (group % 1000) - salt
 */
export function decodeJuicyPayload(encoded: string): string {
  if (encoded.length < 8) throw new Error("Payload player terlalu pendek");

  const body = encoded.slice(0, -3);
  const tail = encoded.slice(-3);
  const saltText = Array.from(tail)
    .map((char) => String(char.charCodeAt(0) - 100))
    .join("");
  const salt = Number(saltText);
  if (!Number.isFinite(salt)) throw new Error("Salt payload tidak valid");

  const b64 = body.replace(/_/g, "+").replace(/-/g, "/");
  const pad = (4 - (b64.length % 4)) % 4;
  const raw = Buffer.from(b64 + "=".repeat(pad), "base64").toString("latin1");

  let digits = "";
  for (const char of raw) {
    const index = (SYMBOL_MAP as readonly string[]).indexOf(char);
    if (index < 0) throw new Error("Karakter payload tidak dikenal");
    digits += String(index);
  }

  const groups = digits.match(/.{4}/g) ?? [];
  let output = "";
  for (const group of groups) {
    const code = (parseInt(group, 10) % 1000) - salt;
    output += String.fromCharCode(code);
  }
  return output;
}

function decodeJsStringInner(inner: string): string {
  try {
    return JSON.parse(`"${inner.replace(/"/g, '\\"')}"`) as string;
  } catch {
    return inner.replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) =>
      String.fromCharCode(parseInt(h, 16)),
    );
  }
}

/** Extract and concatenate the string literals passed to _juicycodes(...). */
export function extractEncodedPayload(html: string): string {
  const marker = "_juicycodes(";
  const start = html.indexOf(marker);
  if (start < 0) throw new Error("Payload _juicycodes tidak ditemukan");

  const argStart = start + marker.length;
  let i = argStart;
  let inString = false;
  let quote = "";
  let depth = 0;
  for (; i < html.length; i++) {
    const c = html[i];
    if (inString) {
      if (c === "\\") {
        i++;
        continue;
      }
      if (c === quote) inString = false;
      continue;
    }
    if (c === '"' || c === "'") {
      inString = true;
      quote = c;
      continue;
    }
    if (c === "(") depth++;
    else if (c === ")") {
      if (depth === 0) break;
      depth--;
    }
  }
  const call = html.slice(argStart, i);
  const parts: string[] = [];
  const re = /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(call)) !== null) {
    parts.push(decodeJsStringInner(match[1] ?? match[2] ?? ""));
  }
  if (!parts.length) throw new Error("Literal _juicycodes tidak ditemukan");
  return parts.join("");
}

function extractJsonObject(source: string): string {
  const assign = source.match(/(?:var\s+config\s*=|=\s*)/);
  const start = source.indexOf("{", assign?.index !== undefined ? assign.index + assign[0].length - 1 : 0);
  if (start < 0) throw new Error("Konfigurasi player tidak ditemukan");

  let depth = 0;
  let inString = false;
  let quote = "";
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (inString) {
      if (c === "\\") {
        i++;
        continue;
      }
      if (c === quote) inString = false;
      continue;
    }
    if (c === '"' || c === "'") {
      inString = true;
      quote = c;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error("Objek konfigurasi player tidak tertutup");
}

/** Decode the player page HTML into the player's config JSON. */
export function extractPlayerConfig(html: string): JuicyConfig {
  const enc = extractEncodedPayload(html);
  const code = decodeJuicyPayload(enc);
  const json = extractJsonObject(code);
  return JSON.parse(json) as JuicyConfig;
}

// The stream CDN rotates subdomains (datura/daisy…, malabo/radian/hyperion…).
const STREAM_HOST_SUFFIXES = [".groovy.monster", ".havanabrown.im"];

export function allowedStreamHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return STREAM_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}
