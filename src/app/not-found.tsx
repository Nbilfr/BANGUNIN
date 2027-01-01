import Link from "next/link";
import Navbar from "@/components/nav/Navbar";
import Footer from "@/components/ui/Footer";

export default function NotFound() {
  return (
    <>
      <Navbar />
      <main className="page">
        <div className="empty-state">
          <h2>Halaman tidak ditemukan</h2>
          <p>
            Alamat yang Anda buka tidak tersedia atau judulnya sudah dipindahkan dari katalog
            sumber.
          </p>
          <div className="detail-actions">
            <Link href="/" className="nf-btn nf-btn-play">
              Ke Beranda
            </Link>
            <Link href="/movies" className="nf-btn nf-btn-info">
              Jelajahi Film
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
