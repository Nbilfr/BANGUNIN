import Link from "next/link";
import { getCategoryPage } from "@/lib/rebahin/queries";
import {
  COUNTRIES,
  GENRES,
  QUALITIES,
  SERIES_CATEGORIES,
  YEARS,
  findCountry,
  findGenre,
} from "@/lib/rebahin/taxonomies";
import GridCard from "@/components/card/GridCard";
import Pagination from "@/components/ui/Pagination";

type CategoryKind = "genre" | "country" | "year" | "quality";

interface CategoryListingProps {
  kind: CategoryKind;
  slug: string;
  page: number;
  baseHref: string;
}

export default async function CategoryListing({
  kind,
  slug,
  page,
  baseHref,
}: CategoryListingProps) {
  const data = await getCategoryPage(kind, slug, page);

  const title =
    kind === "genre"
      ? `Genre ${findGenre(slug)?.name ?? slug}`
      : kind === "country"
        ? `Film & Series dari ${findCountry(slug)?.name ?? slug}`
        : kind === "year"
          ? `Rilis Tahun ${slug}`
          : `Kualitas ${slug.toUpperCase()}`;

  const filters: { name: string; slug: string }[] =
    kind === "genre"
      ? [...GENRES, ...SERIES_CATEGORIES]
      : kind === "country"
        ? COUNTRIES
        : kind === "year"
          ? YEARS.map((year) => ({ name: year, slug: year }))
          : QUALITIES;

  const filterBase = kind === "quality" ? "/quality" : `/${kind}`;

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">{title}</h1>
        <p className="page-subtitle">
          Halaman {data.page} dari {data.totalPages.toLocaleString("id-ID")}
        </p>
      </div>

      <div className="filter-row" aria-label={`Filter ${kind}`}>
        <span className="filter-label">
          {kind === "genre" ? "Genre" : kind === "country" ? "Negara" : kind === "year" ? "Tahun" : "Kualitas"}
        </span>
        {filters.map((option) => (
          <Link
            key={option.slug}
            href={`${filterBase}/${option.slug}`}
            className={`filter-chip${option.slug === slug ? " is-active" : ""}`}
          >
            {option.name}
          </Link>
        ))}
      </div>

      {data.items.length ? (
        <>
          <div className="card-grid">
            {data.items.map((card) => (
              <GridCard key={card.id} card={card} />
            ))}
          </div>
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            hasNext={data.hasNext}
            hrefFor={(p) => (p <= 1 ? baseHref : `${baseHref}?page=${p}`)}
          />
        </>
      ) : (
        <div className="empty-state">
          <h2>Belum ada judul di kategori ini</h2>
          <p>Coba halaman lain atau pilih kategori berbeda.</p>
          <Link href="/" className="nf-btn nf-btn-play">
            Ke Beranda
          </Link>
        </div>
      )}
    </div>
  );
}
