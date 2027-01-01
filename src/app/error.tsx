"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Halaman gagal dimuat:", error.message);
  }, [error]);

  return (
    <div className="page">
      <div className="error-box" role="alert">
        <h2>Katalog gagal dimuat</h2>
        <p style={{ margin: "0 0 16px", color: "var(--nf-muted)", lineHeight: 1.6 }}>
          Server sumber tidak merespons atau sedang sibuk. Coba muat ulang halaman ini; bila
          tetap gagal, kembali ke beranda dan buka judul lain.
        </p>
        <div className="detail-actions" style={{ marginTop: 0 }}>
          <button type="button" className="nf-btn nf-btn-play" onClick={() => reset()}>
            Muat Ulang
          </button>
          <Link href="/" className="nf-btn nf-btn-info">
            Ke Beranda
          </Link>
        </div>
      </div>
    </div>
  );
}
