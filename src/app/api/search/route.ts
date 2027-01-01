import { getSearchData } from "@/lib/rebahin/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim().slice(0, 80);
  if (!query) return Response.json({ query: "", items: [] });
  try {
    const data = await getSearchData(query);
    return Response.json({ query: data.query, items: data.items.slice(0, 8) });
  } catch {
    return Response.json({ query, items: [] });
  }
}
