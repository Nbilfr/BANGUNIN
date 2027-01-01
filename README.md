# BANGUNIN

Antarmuka streaming bergaya Netflix untuk katalog Rebahin — tanpa login, tanpa akun.
Semua fitur utama Rebahin di-wire ulang: beranda, film, serial TV, genre, negara,
tahun, kualitas, pencarian, detail film/series, pemutar HLS, DMCA, dan tools.

## Menjalankan

```bash
npm install
npm run dev        # http://localhost:3000
# atau production
npm run build && npm start
```

`npm run lint` menjalankan ESLint (flat config Next.js).

## Fitur

- **Beranda** — billboard hero berputar (5 judul unggulan) + rail baru upload, "Sedang Populer" (dari `/genre/populer/`), Featured, film terbaru, genre/negara, serial TV; rail bergeser otomatis tiap 7 detik (berhenti saat hover/fokus/drag, hormati `prefers-reduced-motion`).
- **Film / Series TV** — katalog dengan paginasi (`?page=N`).
- **Genre / Negara / Tahun / Kualitas** — halaman kategori dengan filter chip dan
  paginasi. Genre serial yang memakai slash (mis. `drama/series-malaysia`) didukung
  lewat route catch-all.
- **Pencarian** — `/search?q=...` dengan paginasi asli (`/page/N/?s=`, prioritas slot upstream lebih tinggi), live suggest di navbar lewat `/api/search`.
- **Detail** — backdrop, rating, sinopsis, metadata, genre/negara/pemeran, play,
  trailer (tautan YouTube), Daftar Saya, dan rail "Judul Serupa".
- **Pemutar HLS** — `/watch/[type]/[slug]` memakai `hls.js` + proxy HLS internal:
  play/pause, seek ±10 detik, progress bar, volume/mute, layar penuh, kontrol
  keyboard (`Space/K`, `←/→`, `↑/↓`, `M`, `F`), judul, status loading/error + coba lagi.
- **Daftar Saya** — disimpan di `localStorage` (`bangunin:mylist:v1`, migrasi otomatis dari kunci lama `netflixindo:mylist:v1`), sinkron
  antar-tab lewat event `storage`.
- **DMCA & Tools** — konten diambil dari halaman sumber, disanitasi di server.
- **Privasi** — halaman lokal yang menjelaskan tidak ada akun/basis data pengguna.

## Arsitektur

```
src/app/
  (site)/          halaman dengan Navbar + Footer
  watch/           halaman pemutar (tanpa chrome situs)
  api/img          proxy gambar dengan allowlist host + cache memori + dedupe
  api/stream       resolve konfigurasi stream (JSON)
  api/hls/playlist proxy m3u8; rewrite segmen + URI ke proxy & sid cookie
  api/hls/segment  forward Range/Cookie ke host stream (200/206, streaming body)
  hlsProbe.ts      cek segmen pertama punya SPS H.264 (deteksi encode rusak) sebelum diputar
  api/abyss/stream proxy MP4 player Abyss (dekripsi 64 KiB awal / part `/sora/`)
  api/search       live suggest (8 hasil)
src/lib/rebahin/
  client.ts        resolver domain aktif, fetch HTML + retry, helpers URL/gambar
  cache.ts         cache memori TTL
  parse/           parser kartu/home/detail/episodes/static page + sanitasi
  decode.ts        decoder payload `_juicycodes` player Odading
  abyss.ts         decoder player Abyss (AES-CTR `datas` -> rendisi MP4 / part)
  stream.ts        play page -> iframe player -> config HLS (player host 199.87.210.226)
  cookies.ts       cookie jar per sid playlist
  queries/         query tersusun (home, list, kategori, search, detail, related, static)
  taxonomies.ts    genre / negara / tahun / kualitas / tools
src/components/    Navbar, Footer, BillboardHero, Rail, PosterCard, GridCard,
                   WatchClient, MyListProvider/MyListButton, Pagination, Icons
```

### Alur playback

1. Halaman `/watch/[type]/[slug]` memanggil `resolveStream()` di server: ambil
   halaman play → decode base64 `data-iframe` → pilih player `199.87.210.226` →
   decode konfigurasi JuicyCodes → URL master m3u8 (host `datura.groovy.monster`).
   Bila server itu tidak tersedia, resolver jatuh ke embed Abyss
   (`player.abyssplayer.com/<slug>` atau short link `short.ink`/`short.icu`):
   `datas` base64 didekripsi AES-256-CTR (seed `user_id:slug:md5_id`) menjadi
   daftar rendisi MP4. Rendisi satu-file disajikan lewat `/api/abyss/stream?u=...`
   (64 KiB pertama terenkripsi didekripsi saat streaming); rendisi part disajikan
   lewat `/api/abyss/stream?c=...` dengan token `/sora/` per part 2 MiB.
2. Sebelum stream HLS diserahkan ke pemutar, `probeHlsPlayable()` mengambil segmen
   pertama (64 KiB) dan memeriksa adanya NAL SPS H.264. Sebagian encode JuicyCodes
   terbaru tidak membawa SPS/PPS sehingga browser hanya bisa memutar suara; kandidat
   seperti itu dilewati dan `resolveStream()` otomatis jatuh ke server berikutnya
   (Abyss, `mode: "file"`). Bila semua server rusak, halaman menampilkan pesan
   yang jelas.
3. Browser memuat `/api/hls/playlist?u=<m3u8>`; proxy mengambil playlist dengan
   header Android WebView, menyimpan `Set-Cookie` ke sid, lalu menulis ulang setiap
   segmen menjadi `/api/hls/segment?u=...&sid=...`.
4. `hls.js` menarik segmen lewat proxy; route segmen meneruskan `Range` dan cookie
   lalu mengembalikan `200`/`206` dengan `Content-Range` apa adanya.
5. Pemutar memulihkan `MEDIA_ERROR` sekali lewat `recoverMediaError()`; error fatal
   menampilkan status + tombol "Coba Lagi" (membuat instance HLS baru) dan
   "Coba Server Lain". Watchdog memeriksa `getVideoPlaybackQuality().totalVideoFrames`:
   bila setelah 2 detik berjalan tanpa satu pun frame video ter-decode, ditampilkan
   pesan "Server ini hanya mengirim suara tanpa gambar".
6. Untuk stream Abyss (`mode: "file"`), `WatchClient` memakai `<video src>` native
   langsung ke proxy MP4 (Range/seek didukung). Judul yang di halaman sumber hanya
   punya embed trailer YouTube dilaporkan "Sumber ini tidak menyediakan server
   video untuk judul ini".

Catatan keamanan: fetch halaman player memakai `rejectUnauthorized: false` karena
host `199.87.210.226` mengirim rantai sertifikat tidak lengkap; hanya dipakai untuk
mengambil halaman player publik. Proxy gambar dan HLS membatasi host yang diizinkan.

### Environment variable opsional

- `REBAHIN_BASE_URL` — paksa base URL sumber (tanpa resolver domain). Default:
  resolver `testapk.xyz` dengan fallback `https://airkelapaasli.site`.

## Verifikasi

- `npx tsc --noEmit` — bersih.
- `npx eslint .` — bersih.
- `npx next build` — sukses.
- Browser (Chrome headless via CDP, 1440×900 + 390×844):
  - Semua route utama `200` (termasuk kategori, search halaman 1 & 2, detail
    movie/series, my-list, dmca, tools, privacy); route tak dikenal `404`.
  - Home hero + rails render; hover card overlay `opacity: 1`; dropdown "Jelajahi"
    45 tautan; mobile tanpa overflow horizontal; drawer mobile terbuka.
  - Daftar Saya: tambah dari detail → tersimpan di localStorage → tampil di
    `/my-list` setelah navigasi → hapus → kosong.
  - Pencarian: halaman 2 menampilkan hasil berbeda (`Shin Ultraman`, dst.).
  - Playback film `Godzilla Minus Zero`: `currentTime` 0 → 1.67 → 4.67 dtk,
    `readyState 4`, `video.error null`, playlists `200`, segments `206`.
  - Playback series `Style Wars: Season 1`: `currentTime` 0 → 1.55 → 4.55 dtk,
    `readyState 4`, `video.error null`, playlists `200`, segments `206`.
  - Playback Abyss: `Kung Fu (2026)` (single-file, 720p), `Haiku (2026)` dan
    `Nonton Eternals (2021)` via short link (part `/sora/`, 720p) —
    `currentTime` 0 → 3.7 → 6.7 dtk, `readyState 4`, `video.error null`,
    proxy `/api/abyss/stream` `200`/`206`.

## Batasan / risiko

- Sumber katalog pihak ketiga dapat berubah struktur, memblokir sementara (5xx),
  atau mematikan player host kapan saja; parser dan resolver dapat perlu disesuaikan.
- `BANGUNIN` bukan afiliasi Netflix, Inc. dan tidak memiliki konten; seluruh
  katalog dan stream berasal dari sumber Rebahin.
- Kualitas stream mengikuti yang disediakan sumber (label 480P/720P, biasanya satu
  URL media playlist per judul).
