<p align="center">
  <img src="public/bangunin-logo.png" alt="BANGUNIN" width="380">
</p>

<p align="center">
  BANGUNIN is a complete movie catalog and streaming website.<br>
  Antarmuka streaming bergaya Netflix untuk katalog film dan serial Rebahin — tanpa login, langsung putar.
</p>

---

BANGUNIN dibangun dari hasil sniffing aplikasi Android Rebahin dan verifikasi ulang terhadap website Rebahin. Alur yang diambil dari APK/traffic WebView: resolver domain aktif (`testapk.xyz/get_link_alamat.php`), header WebView Android (`User-Agent`, `X-Requested-With: com.example.rebahin`), halaman play (`data-iframe` base64), player JuicyCodes (`_juicycodes` ter-obfuscate → config JSON), HLS `datura.groovy.monster` dengan segmen `EXT-X-BYTERANGE`, dan server cadangan Abyss (`player.abyssplayer.com`) dengan payload `datas` AES-256-CTR. Struktur halaman, selector card/detail, pencarian, dan halaman statis diambil dari HTML publik website lalu dinormalisasi ke domain aktif.

Tidak ada akun atau database pengguna. Katalog, gambar, dan stream seluruhnya berasal dari Rebahin.

## Fitur

- Home: billboard hero, rail Baru Upload, Sedang Populer (`/genre/populer/`), Featured, Film Terbaru, genre/negara, serial TV. Rail bergeser otomatis tiap 7 detik dan berhenti saat hover/fokus/drag atau `prefers-reduced-motion`.
- Film (`/movies`) dan Series TV (`/tv-shows`) dengan paginasi.
- Kategori genre (termasuk slug berslash seperti `drama/series-malaysia`), negara, tahun, kualitas.
- Pencarian (`/search?q=`) dengan paginasi `/page/N/?s=`, live suggest 8 hasil lewat `/api/search`.
- Detail film/series: rating, sinopsis, metadata, genre, negara, pemain, sutradara, trailer YouTube, tombol Putar, Daftar Saya, dan rail judul serupa.
- Pemutar: server picker dengan badge kualitas (Server 1/2/3 · 720P), episode series, HLS via `hls.js` lewat proxy internal, MP4 Abyss via proxy internal, kontrol keyboard, fullscreen, pemulihan error, dan watchdog frame.
- Daftar Saya di `localStorage` (`bangunin:mylist:v1`, migrasi otomatis dari `netflixindo:mylist:v1`) dan sinkron antar-tab.
- DMCA, Tools, dan Privasi dari halaman sumber.
- Responsif 390/768/1440 px.

## Menjalankan

```bash
npm install
npm run dev
# buka http://localhost:3000
```

Production:

```bash
npm run build
npm start
```

Script lain: `npm run typecheck` (`tsc --noEmit`), `npm run lint` (`eslint .`).

Environment variable opsional:

- `REBAHIN_BASE_URL` — paksa domain sumber, tanpa resolver `testapk.xyz`. Default fallback `https://airkelapaasli.site`.

## Struktur

```text
src/
  app/
    (site)/                     halaman publik + navbar/footer
    watch/[type]/[slug]/        halaman pemutar
    api/img/                    proxy gambar (allowlist + cache + dedupe)
    api/stream/[type]/[slug]/   resolve config stream (JSON)
    api/hls/playlist/           proxy playlist m3u8 + rewrite segmen
    api/hls/segment/            proxy segmen (Range, cookie jar)
    api/abyss/stream/           proxy MP4 Abyss (dekripsi head 64 KiB / part /sora/)
    api/search/                 live suggest
  components/                   Navbar, BillboardHero, Rail, PosterCard, GridCard,
                                WatchClient, PlayerControls, MyList, Pagination, dll
  lib/rebahin/
    client.ts                   resolver domain, fetch HTML + retry/prioritas, normalisasi URL
    cache.ts                    cache memori TTL + stale fallback
    parse/                      parser card, home, detail, episode, static page
    decode.ts                   decoder payload JuicyCodes
    abyss.ts                    decoder Abyss (AES-256-CTR, rendisi, part /sora/)
    hlsProbe.ts                 deteksi segmen HLS tanpa SPS H.264
    stream.ts                   resolver server/player → HLS atau file
    cookies.ts                  cookie jar per sid playlist
    queries/                    query home, list, kategori, search, detail, static
    taxonomies.ts               daftar genre/negara/tahun/kualitas/tools
```

## Alur singkat

1. Halaman detail memanggil halaman film/series upstream lewat proxy parser internal.
2. Tombol Putar membuka `/watch/[type]/[slug]`. Server mengambil halaman play, men-decode `data-iframe`, lalu men-decode player: JuicyCodes → m3u8, atau Abyss → MP4.
3. Sebelum HLS diputar, segmen pertama diperiksa SPS H.264-nya. Encode sumber yang rusak (tanpa SPS/PPS, hanya audio) dilewati dan resolver pindah ke server berikutnya (Abyss).
4. Playlist dan segmen diproksi lewat `/api/hls/playlist` dan `/api/hls/segment` dengan header WebView Android. Playlist di-rewrite agar semua segmen dan URI melewati origin kita.
5. `WatchClient` memutar HLS lewat `hls.js` atau MP4 native untuk Abyss, dengan server picker, kontrol, dan watchdog `totalVideoFrames`.

Detail endpoint upstream, selector, header, algoritma decode, format HLS, dan API internal ada di:

- [docs/api-rebahin.md](docs/api-rebahin.md)
- [docs/decoding.md](docs/decoding.md)

## Menjalankan otomatis

Windows (Task Scheduler, jalan saat login):

```powershell
schtasks /Create /TN "BANGUNIN" /SC ONLOGON /TR "cmd /c cd /d C:\path\to\BANGUNIN && npm run build && npm start" /RL HIGHEST
```

Linux (systemd, mis. `/etc/systemd/system/bangunin.service`):

```ini
[Unit]
Description=BANGUNIN
After=network.target

[Service]
WorkingDirectory=/opt/bangunin
ExecStart=/usr/bin/npm start
Restart=always
Environment=NODE_ENV=production
Environment=PORT=3000

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now bangunin
```

PM2 (Windows/Linux):

```bash
npm run build
pm2 start npm --name bangunin -- start
pm2 save
pm2 startup
```

Vercel: import repo GitHub `Nbilfr/BANGUNIN`, framework Next.js, tanpa environment wajib. Route streaming memakai Node.js runtime.
