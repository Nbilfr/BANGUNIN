import Link from "next/link";
import { notFound } from "next/navigation";
import { getRelatedForDetail, getSeriesEpisodes, getTitleDetail } from "@/lib/rebahin/queries";
import { findCountry, findGenre } from "@/lib/rebahin/taxonomies";
import type { MediaCard, TitleDetail } from "@/lib/rebahin/types";
import Rail from "@/components/row/Rail";
import MyListButton from "@/components/mylist/MyListButton";
import { PlayIcon } from "@/components/ui/Icons";

interface TitlePageProps {
  params: Promise<{ type: string; slug: string }>;
}

function toCard(detail: TitleDetail): MediaCard {
  return {
    id: detail.id,
    type: detail.type,
    slug: detail.slug,
    href: detail.href,
    title: detail.title,
    quality: detail.quality,
    rating: detail.rating,
    duration: detail.duration,
    image: detail.poster ?? detail.backdrop,
  };
}

export async function generateMetadata({ params }: TitlePageProps) {
  const { type, slug } = await params;
  if (type !== "movie" && type !== "series") return { title: "Judul tidak ditemukan" };
  try {
    const detail = await getTitleDetail(type, slug);
    return {
      title: detail.title,
      description: detail.synopsis?.slice(0, 160),
    };
  } catch {
    return { title: "Judul tidak ditemukan" };
  }
}

export default async function TitlePage({ params }: TitlePageProps) {
  const { type, slug } = await params;
  if (type !== "movie" && type !== "series") notFound();

  let detail: TitleDetail;
  try {
    detail = await getTitleDetail(type, slug);
  } catch (error) {
    if (error instanceof Error && /Upstream 404/.test(error.message)) notFound();
    throw error;
  }

  const [related, episodes] = await Promise.all([
    getRelatedForDetail(detail),
    detail.type === "series"
      ? getSeriesEpisodes(detail.slug).catch(() => [])
      : Promise.resolve([]),
  ]);
  const card = toCard(detail);

  return (
    <article>
      <section className="detail-hero">
        <div className="detail-hero-media">
          {detail.backdrop && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={detail.backdrop} alt="" />
          )}
        </div>
        <div className="detail-hero-content">
          <div className="detail-kicker">
            {detail.type === "series" ? "Serial TV" : "Film"}
            {detail.quality ? ` · ${detail.quality}` : ""}
          </div>
          <h1 className="detail-title">{detail.title}</h1>
          <div className="detail-meta">
            {detail.rating && <span className="rating">★ {detail.rating}</span>}
            {detail.releaseDate && <span>{detail.releaseDate}</span>}
            {detail.duration && <span>{detail.duration}</span>}
            {detail.countries.length > 0 && (
              <span>{detail.countries.map((country) => country.name).join(", ")}</span>
            )}
            {detail.type === "series" && episodes.length > 0 && (
              <span>{episodes.length} Episode</span>
            )}
            <span>{detail.type === "series" ? "Series" : "Film"}</span>
          </div>
          {detail.type === "series" && episodes.length > 0 && (
            <div className="hero-episodes">
              <div className="hero-episodes-head">
                <span>Daftar Episode</span>
                <span className="detail-episodes-count">{episodes.length} episode</span>
              </div>
              <div className="hero-episodes-row" aria-label="Pilih episode">
                {episodes.map((entry) => (
                  <Link
                    key={entry.number}
                    href={`/watch/series/${detail.slug}?ep=${entry.number}`}
                    className="episode-chip"
                  >
                    {entry.label.replace(/^Ep\s*/i, "")}
                  </Link>
                ))}
              </div>
            </div>
          )}
          <div className="detail-actions">
            <Link
              href={`/watch/${detail.type}/${detail.slug}`}
              className="nf-btn nf-btn-play"
            >
              <PlayIcon />
              Putar
            </Link>
            <MyListButton item={card} />
            {detail.trailerId && (
              <a
                href={`https://www.youtube.com/watch?v=${detail.trailerId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="nf-btn nf-btn-ghost"
              >
                Trailer
              </a>
            )}
          </div>
        </div>
      </section>

      <section className="detail-body">
        <div>
          <p className="detail-synopsis">
            {detail.synopsis || "Sinopsis belum tersedia untuk judul ini."}
          </p>
        </div>

        <aside className="detail-info">
          {detail.genres.length > 0 && (
            <div className="detail-info-row">
              <span className="detail-info-label">Genre</span>
              <div className="tag-row">
                {detail.genres.map((genre) => {
                  const known = findGenre(genre.slug);
                  return known ? (
                    <Link key={genre.slug} href={`/genre/${genre.slug}`} className="tag">
                      {genre.name}
                    </Link>
                  ) : (
                    <span key={genre.slug} className="tag">
                      {genre.name}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {detail.countries.length > 0 && (
            <div className="detail-info-row">
              <span className="detail-info-label">Negara</span>
              <div className="tag-row">
                {detail.countries.map((country) => {
                  const known = findCountry(country.slug);
                  return known ? (
                    <Link key={country.slug} href={`/country/${country.slug}`} className="tag">
                      {country.name}
                    </Link>
                  ) : (
                    <span key={country.slug} className="tag">
                      {country.name}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {detail.directors.length > 0 && (
            <div className="detail-info-row">
              <span className="detail-info-label">Sutradara</span>
              <span className="detail-info-value">{detail.directors.join(", ")}</span>
            </div>
          )}

          {detail.actors.length > 0 && (
            <div className="detail-info-row">
              <span className="detail-info-label">Pemeran</span>
              <span className="detail-info-value">{detail.actors.join(", ")}</span>
            </div>
          )}

          {detail.releaseDate && (
            <div className="detail-info-row">
              <span className="detail-info-label">Tanggal Rilis</span>
              <span className="detail-info-value">{detail.releaseDate}</span>
            </div>
          )}

          {detail.duration && (
            <div className="detail-info-row">
              <span className="detail-info-label">Durasi</span>
              <span className="detail-info-value">{detail.duration}</span>
            </div>
          )}
        </aside>
      </section>

      {related.length > 0 && (
        <Rail rail={{ id: "related", title: "Judul Serupa", items: related }} />
      )}
    </article>
  );
}
