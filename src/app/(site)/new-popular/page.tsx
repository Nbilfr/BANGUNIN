import Link from "next/link";
import { getHomeData } from "@/lib/rebahin/queries";
import Rail from "@/components/row/Rail";

export const revalidate = 600;

export const metadata = { title: "Baru & Populer" };

const WANTED = ["baru-upload", "top-rating", "xtab2", "stab1"];

export default async function NewPopularPage() {
  const home = await getHomeData();
  const rails = home.rails.filter((rail) => WANTED.includes(rail.id));

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Baru &amp; Populer</h1>
        <p className="page-subtitle">
          Rilisan terbaru dan judul dengan rating tertinggi dari katalog Rebahin.
        </p>
        <div className="filter-row" style={{ padding: "14px 0 0" }}>
          <Link href="/movies" className="filter-chip">
            Semua Film
          </Link>
          <Link href="/tv-shows" className="filter-chip">
            Semua Series
          </Link>
          <Link href="/genre/action" className="filter-chip">
            Action
          </Link>
          <Link href="/genre/horror" className="filter-chip">
            Horror
          </Link>
          <Link href="/year/2026" className="filter-chip">
            Rilis 2026
          </Link>
        </div>
      </div>

      {rails.length === 0 ? (
        <div className="empty-state">
          <h2>Belum ada judul baru</h2>
          <p>Katalog sedang tidak bisa dihubungi. Coba beberapa saat lagi.</p>
        </div>
      ) : (
        rails.map((rail) => <Rail key={rail.id} rail={rail} />)
      )}
    </div>
  );
}
