import Link from "next/link";
import { getSearchData } from "@/lib/rebahin/queries";
import GridCard from "@/components/card/GridCard";
import Pagination from "@/components/ui/Pagination";
import SearchBar from "@/components/search/SearchBar";

export const dynamic = "force-dynamic";

interface PageProps {
  searchParams: Promise<{ q?: string; page?: string }>;
}

export async function generateMetadata({ searchParams }: PageProps) {
  const { q } = await searchParams;
  return { title: q ? `Hasil "${q}"` : "Cari" };
}

export default async function SearchPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const query = (params.q ?? "").trim().slice(0, 80);
  const page = Math.max(1, Math.min(50, Number.parseInt(params.page ?? "1", 10) || 1));

  const data = query ? await getSearchData(query, page) : null;

  return (
    <div className="search-page">
      <div className="page-head" style={{ paddingBottom: 0 }}>
        <h1 className="page-title">Cari</h1>
      </div>
      <SearchBar key={query} initialQuery={query} />

      {!query && (
        <div className="empty-state">
          <h2>Ketik judul film atau series</h2>
          <p>
            Cari judul dari katalog Rebahin — film layar lebar, serial Asia, anime, dan
            lainnya.
          </p>
        </div>
      )}

      {query && data && data.items.length === 0 && (
        <div className="empty-state">
          <h2>Tidak ada hasil untuk “{query}”</h2>
          <p>
            Coba kata kunci lain yang lebih pendek, atau lihat katalog film dan serial
            terbaru.
          </p>
          <div className="detail-actions">
            <Link href="/movies" className="nf-btn nf-btn-play">
              Jelajahi Film
            </Link>
            <Link href="/tv-shows" className="nf-btn nf-btn-info">
              Jelajahi Series
            </Link>
          </div>
        </div>
      )}

      {query && data && data.items.length > 0 && (
        <>
          <div className="page-head" style={{ paddingTop: 18 }}>
            <p className="page-subtitle">
              Hasil untuk “{query}” — halaman {data.page} dari {data.totalPages.toLocaleString("id-ID")}
            </p>
          </div>
          <div className="card-grid">
            {data.items.map((card) => (
              <GridCard key={card.id} card={card} />
            ))}
          </div>
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            hasNext={data.hasNext}
            hrefFor={(p) =>
              p <= 1
                ? `/search?q=${encodeURIComponent(query)}`
                : `/search?q=${encodeURIComponent(query)}&page=${p}`
            }
          />
        </>
      )}
    </div>
  );
}
