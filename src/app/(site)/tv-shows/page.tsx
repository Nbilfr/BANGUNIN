import Link from "next/link";
import { getPaginatedList } from "@/lib/rebahin/queries";
import GridCard from "@/components/card/GridCard";
import Pagination from "@/components/ui/Pagination";
import { SERIES_CATEGORIES } from "@/lib/rebahin/taxonomies";

export const revalidate = 600;

export const metadata = { title: "Series TV" };

interface PageProps {
  searchParams: Promise<{ page?: string }>;
}

export default async function TvShowsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const page = Math.max(1, Math.min(50, Number.parseInt(params.page ?? "1", 10) || 1));
  const data = await getPaginatedList("/series/", page);

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Series TV</h1>
        <p className="page-subtitle">
          Serial Asia, Barat, dan anime — halaman {data.page} dari{" "}
          {data.totalPages.toLocaleString("id-ID")}
        </p>
      </div>

      <div className="filter-row">
        <span className="filter-label">Jenis</span>
        {SERIES_CATEGORIES.map((cat) => (
          <Link key={cat.slug} href={`/genre/${cat.slug}`} className="filter-chip">
            {cat.name}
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
            hrefFor={(p) => (p <= 1 ? "/tv-shows" : `/tv-shows?page=${p}`)}
          />
        </>
      ) : (
        <div className="empty-state">
          <h2>Belum ada serial di halaman ini</h2>
          <p>Kembali ke halaman pertama katalog serial.</p>
          <Link href="/tv-shows" className="nf-btn nf-btn-play">
            Kembali ke halaman 1
          </Link>
        </div>
      )}
    </div>
  );
}
