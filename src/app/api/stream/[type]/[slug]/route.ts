import { resolveStream } from "@/lib/rebahin/stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ type: string; slug: string }> },
) {
  const { type, slug } = await context.params;
  if (type !== "movie" && type !== "series") {
    return Response.json({ error: "Tipe tidak valid" }, { status: 400 });
  }
  if (!/^[a-z0-9-]+$/i.test(slug)) {
    return Response.json({ error: "Slug tidak valid" }, { status: 400 });
  }
  const params = new URL(request.url).searchParams;
  const epParam = Number.parseInt(params.get("ep") ?? "", 10);
  const episode = Number.isFinite(epParam) && epParam > 0 ? epParam : undefined;
  const serverParam = Number.parseInt(params.get("server") ?? "", 10);
  const serverIndex = Number.isFinite(serverParam) && serverParam >= 0 ? serverParam : 0;
  try {
    const stream = await resolveStream(type, slug, episode, serverIndex);
    return Response.json(stream);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Gagal menyiapkan stream" },
      { status: 502 },
    );
  }
}
