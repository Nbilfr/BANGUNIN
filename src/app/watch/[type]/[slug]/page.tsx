import Link from "next/link";
import { notFound } from "next/navigation";
import { getSeriesEpisodes, getTitleDetail } from "@/lib/rebahin/queries";
import { resolveStream } from "@/lib/rebahin/stream";
import type { EpisodeRef } from "@/lib/rebahin/types";
import WatchClient from "@/components/watch/WatchClient";

export const dynamic = "force-dynamic";

interface WatchPageProps {
  params: Promise<{ type: string; slug: string }>;
  searchParams: Promise<{ ep?: string; server?: string }>;
}

export async function generateMetadata({ params }: WatchPageProps) {
  const { type, slug } = await params;
  if (type !== "movie" && type !== "series") return { title: "Putar" };
  try {
    const detail = await getTitleDetail(type, slug);
    return { title: `Putar ${detail.title}` };
  } catch {
    return { title: "Putar" };
  }
}

export default async function WatchPage({ params, searchParams }: WatchPageProps) {
  const { type, slug } = await params;
  if (type !== "movie" && type !== "series") notFound();
  if (!/^[a-z0-9-]+$/i.test(slug)) notFound();

  const { ep, server } = await searchParams;
  const requestedEpisode = Number.parseInt(ep ?? "", 10);
  const episodeNumber =
    type === "series" && Number.isFinite(requestedEpisode) && requestedEpisode > 0
      ? requestedEpisode
      : undefined;
  const requestedServer = Number.parseInt(server ?? "", 10);
  const serverIndex =
    Number.isFinite(requestedServer) && requestedServer >= 0 ? requestedServer : 0;

  const [detailResult, streamResult, episodesResult] = await Promise.allSettled([
    getTitleDetail(type, slug),
    resolveStream(type, slug, episodeNumber, serverIndex),
    type === "series"
      ? getSeriesEpisodes(slug)
      : Promise.resolve([] as EpisodeRef[]),
  ]);

  const detail = detailResult.status === "fulfilled" ? detailResult.value : null;
  const stream = streamResult.status === "fulfilled" ? streamResult.value : null;
  const episodes = episodesResult.status === "fulfilled" ? episodesResult.value : [];
  const currentEpisode =
    episodes.find((entry) => entry.number === episodeNumber)?.number ?? episodes[0]?.number;
  const backHref = `/title/${type}/${slug}`;

  if (!stream) {
    const rawReason =
      streamResult.status === "rejected" && streamResult.reason instanceof Error
        ? streamResult.reason.message
        : "Server streaming tidak merespons.";
    const reason = /Upstream (403|5\d\d)|menolak \((403|5\d\d)\)/.test(rawReason)
      ? "Server sumber sedang sibuk atau menolak permintaan. Coba lagi beberapa saat lagi."
      : rawReason;
    return (
      <div className="watch-root">
        <div className="watch-status" role="alert">
          <h2>Stream belum tersedia</h2>
          <p>{reason}</p>
          <div className="detail-actions">
            <Link
              href={`/watch/${type}/${slug}${episodeNumber ? `?ep=${episodeNumber}` : ""}`}
              className="nf-btn nf-btn-play"
            >
              Coba Lagi
            </Link>
            <Link href={backHref} className="nf-btn nf-btn-info">
              Kembali ke Detail
            </Link>
            {detail?.trailerId && (
              <a
                href={`https://www.youtube.com/watch?v=${detail.trailerId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="nf-btn nf-btn-ghost"
              >
                Tonton Trailer
              </a>
            )}
            <Link href="/" className="nf-btn nf-btn-ghost">
              Beranda
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const mode = stream.mode ?? "hls";
  const playlistUrl =
    mode === "file"
      ? stream.streamUrl
      : `/api/hls/playlist?u=${encodeURIComponent(stream.streamUrl)}`;

  return (
    <WatchClient
      title={detail?.title ?? "Sedang diputar"}
      backHref={backHref}
      playlistUrl={playlistUrl}
      mode={mode}
      poster={detail?.backdrop ?? detail?.poster ?? stream.image}
      episodes={episodes.map((entry) => ({ number: entry.number, label: entry.label }))}
      currentEpisode={currentEpisode}
      watchBase={`/watch/${type}/${slug}`}
      servers={stream.servers}
      serverIndex={stream.serverIndex ?? 0}
    />
  );
}
