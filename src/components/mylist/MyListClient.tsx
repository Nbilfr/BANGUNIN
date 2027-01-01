"use client";

import Link from "next/link";
import { useMyList } from "@/components/mylist/MyListProvider";
import GridCard from "@/components/card/GridCard";
import { PlayIcon } from "@/components/ui/Icons";

export default function MyListClient() {
  const { items, ready, remove } = useMyList();

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Daftar Saya</h1>
        <p className="page-subtitle">
          Tersimpan di perangkat ini saja — tanpa akun, tanpa login.
        </p>
      </div>

      {!ready ? (
        <div className="card-grid" aria-hidden="true">
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className="grid-card skeleton" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <h2>Daftar Saya masih kosong</h2>
          <p>
            Tambahkan film atau series lewat tombol &ldquo;Daftar Saya&rdquo; di halaman detail
            atau ikon + pada kartu judul. Daftar ini tersimpan di browser ini saja.
          </p>
          <Link href="/" className="nf-btn nf-btn-play">
            <PlayIcon />
            Cari Tontonan
          </Link>
        </div>
      ) : (
        <>
          <div className="filter-row">
            <span className="filter-label">{items.length} judul tersimpan</span>
            <button
              type="button"
              className="filter-chip"
              onClick={() => {
                for (const item of items) remove(item.id);
              }}
            >
              Kosongkan daftar
            </button>
          </div>
          <div className="card-grid">
            {items.map((card) => (
              <GridCard key={card.id} card={card} showMyList />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
