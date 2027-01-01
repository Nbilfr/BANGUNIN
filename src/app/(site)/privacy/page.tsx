import Link from "next/link";
import { SITE } from "@/lib/site";

export const metadata = { title: "Privasi" };

export default function PrivacyPage() {
  return (
    <div className="legal-page">
      <h1>Privasi</h1>
      <p className="page-subtitle">Ringkasan data yang dipakai {SITE.name}.</p>
      <div className="legal-content">
        <h3>Tanpa akun</h3>
        <p>
          {SITE.name} tidak meminta daftar, login, atau email. Tidak ada basis data pengguna
          di sisi kami.
        </p>
        <h3>Daftar Saya</h3>
        <p>
          Judul yang Anda simpan di &ldquo;Daftar Saya&rdquo; hanya disimpan di penyimpanan
          lokal browser (localStorage) perangkat ini dan tidak dikirim ke server.
        </p>
        <h3>Permintaan ke server</h3>
        <p>
          Saat memuat halaman, server kami mengambil katalog dan stream dari halaman sumber.
          Permintaan Anda ke {SITE.name} tidak memuat token akun apa pun karena memang tidak
          ada akun.
        </p>
        <h3>Konten pihak ketiga</h3>
        <p>
          {SITE.name} bukan afiliasi Netflix, Inc. atau pemilik katalog film/series. Semua
          judul berasal dari halaman sumber dan tersedia sebagai tautan antarmuka. Permintaan
          hak cipta dapat dibaca di halaman <Link href="/dmca">DMCA</Link>.
        </p>
      </div>
    </div>
  );
}
