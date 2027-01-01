import Link from "next/link";
import { getPaginatedList } from "@/lib/rebahin/queries";
import GridCard from "@/components/card/GridCard";
import Pagination from "@/components/ui/Pagination";

export const revalidate = 600;

export const metadata = { title: "Film" };

interface ListPageProps {
  searchParams: Promise<{ page?: string }>;
}

export default async function MoviesPage({ searchParams }: ListPageProps) {
  const params = await searchParams;
  const page = Math.max(1, Math.min(50, Number.parseInt(params.page ?? "1", 10) || 1));
  const data = await getPaginatedList("/movies/", page);
  const firstCard = data.items[0];

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Film</h1>
        <p className="page-subtitle">
          {data.totalPages.toLocaleString("id-ID")} halaman film — halaman {data.page} dari{" "}
          {data.totalPages.toLocaleString("id-ID")}
        </p>
      </div>

      {firstCard && (
        <div className="filter-row">
          <span className="filter-label">Mulai dari</span>
          <Link href="/new-popular" className="filter-chip">
            Baru &amp; Populer
          </Link>
          <Link href="/genre/action" className="filter-chip">
            Action
          </Link>
          <Link href="/genre/horror" className="filter-chip">
            Horror
          </Link>
          <Link href="/genre/comedy" className="filter-chip">
            Comedy
          </Link>
          <Link href="/genre/romance" className="filter-chip">
            Romance
          </Link>
          <Link href="/quality/hd" className="filter-chip">
            Kualitas HD
          </Link>
          <Link href="/year/2026" className="filter-chip">
            Rilis 2026
          </Link>
        </div>
      )}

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
            hrefFor={(p) => (p <= 1 ? "/movies" : `/movies?page=${p}`)}
          />
        </>
      ) : (
        <div className="empty-state">
          <h2>Belum ada film di halaman ini</h2>
          <p>Coba kembali ke halaman pertama katalog film.</p>
          <Link href="/movies" className="nf-btn nf-btn-play">
            Kembali ke halaman 1
          </Link>
        </div>
      )}
    </div>
  );
}
