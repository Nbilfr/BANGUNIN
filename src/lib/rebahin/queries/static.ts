import { cached, TTL } from "../cache";
import { fetchUpstreamHtml, getBaseUrl } from "../client";
import { parseStaticPage } from "../parse";
import type { StaticPage } from "../types";

export async function getStaticContent(path: string): Promise<StaticPage> {
  return cached(`static:${path}`, TTL.static, async () => {
    const base = await getBaseUrl();
    const res = await fetchUpstreamHtml(path);
    const page = parseStaticPage(res.html, base);
    if (!page) throw new Error("Konten halaman tidak ditemukan");
    return page;
  });
}
