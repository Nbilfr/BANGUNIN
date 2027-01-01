# API Rebahin — endpoint, header, selector, dan alur internal

Dokumen ini mencatat apa yang dipakai BANGUNIN dari Rebahin, hasil sniff APK Android Rebahin (traffic WebView Android, `com.example.rebahin`) dan verifikasi ulang ke HTML website. Nama host dan path dapat berubah; semua URL di kode dinormalisasi ke domain aktif.

## 1. Domain dan resolver

| Item | Nilai | Sumber / catatan |
| --- | --- | --- |
| Resolver domain | `GET https://testapk.xyz/get_link_alamat.php` | JSON array, field `alamat_url`. Di-cache 15 menit. |
| Fallback | `https://airkelapaasli.site` | Dipakai bila resolver gagal atau `alamat_url` kosong. |
| Env override | `REBAHIN_BASE_URL` | Bila diset, resolver dilewati. |
| Host lama di HTML | `rebahinxxi3.website`, `rebahinxxi3.casa` | Semua link `href`/`src`/canonical yang menunjuk host ini ditulis ulang ke origin aktif. Path dipertahankan. |

`getBaseUrl()` di `lib/rebahin/client.ts`. Resolver memakai UA desktop Chrome; request halaman memakai `DESKTOP_UA` dengan header `Referer: <base>/` dan `Accept-Language: id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7`.

Gambar:
- `image.tmdb.org` → boleh langsung lewat proxy.
- `airkelapaasli.site` / host upstream → lewat proxy `/api/img?u=<url-encoded>`.
- `rebahinxxi3.website/wp-content/uploads/...` dari jaringan server balas 403; selalu ganti host ke origin aktif sebelum fetch.

## 2. Batas request dan antrean

`fetchUpstreamHtml()`:
- Maksimum 4 request upstream in-flight (`MAX_CONCURRENT = 4`) untuk satu proses Node.
- Antrean berprioritas: `0` bulk (rail home, list), `1` user (detail), `2` interactive (search, halaman play/watch).
- Retry 5 kali dengan delay `0, 400, 900, 1600, 2500` ms + jitter ≤250 ms.
- Status 404/410 menghentikan retry. Timeout 20 detik per percobaan.
- `fetch` memakai `cache: "no-store"`, redirect `follow`.

Cache memori (`lib/rebahin/cache.ts`) TTL:

| Key | TTL |
| --- | --- |
| domain | 15 menit |
| home | 10 menit |
| list | 10 menit |
| detail / episode | 30 menit |
| search | 5 menit |
| static | 60 menit |
| stream (player config + halaman play) | 30 detik |
| probe HLS | 10 menit |

Entri yang kedaluwarsa disimpan sebagai stale fallback: jika fetch ulang gagal (520/timeout), nilai lama dikembalikan. Dedupe in-flight per key.

## 3. Halaman publik dan path upstream

| Halaman BANGUNIN | Path upstream | Paginasi |
| --- | --- | --- |
| `/` | `GET /` + 17 file AJAX tab | — |
| `/movies` | `GET /movies/` | `/movies/page/{n}/` |
| `/tv-shows` | `GET /series/` | `/series/page/{n}/` |
| `/genre/{slug}` | `GET /genre/{slug}/` | `/genre/{slug}/page/{n}/` |
| `/country/{slug}` | `GET /country/{slug}/` | `/country/{slug}/page/{n}/` |
| `/year/{year}` | `GET /release-year/{year}/` | `/release-year/{year}/page/{n}/` |
| `/quality/{quality}` | `GET /quality/{slug}/` | `/quality/{slug}/page/{n}/` |
| `/search?q=` | `GET /?s={q}` | `/page/{n}/?s={q}` |
| Detail film | `GET /{slug}/` | — |
| Detail series | `GET /series/{slug}/` | — |
| Halaman play film | `GET /{slug}/play/` | — |
| Halaman play series | `GET /series/{slug}/watch/` | — |
| Play episode series | tombol `a.btn-eps[data-iframe]` di `/series/{slug}/watch/` | — |
| DMCA | `GET /dmca/` | — |
| Tools | `GET /tutorial-download-internet-download-manager/`, `GET /mengatasi-pemblokiran-internet-sehat/` | — |

Tab home (`TAB_IDS` di `queries/constants.ts`):
- `xtab1` Featured, `xtab2` Film Terbaru, `xtab3` Romance, `xtab4` Drama, `xtab5` Action, `xtab6` Sci-Fi
- `mtab1` Jepang, `mtab2` Korea, `mtab3` Thailand, `mtab4` Horror, `mtab5` Coming Soon
- `stab1` TV Series Terbaru, `stab2` Anime Series, `stab3` Drakor Series, `stab4` West Series, `stab5` China Series, `stab6` Japan Series

Tab diambil dari `GET /wp-content/themes/indoxxi/ajax-top-{id}.php` (fungsi JS `getContent(e)` di home memanggil file itu). Label tab di-parse dari `a[onclick]` yang berisi `getContent('...')`; label fallback ada di `FALLBACK_TAB_LABELS`. Section awal home yang ter-render di `#featured` di-parse sebagai rail "Baru Upload".

Urutan Populer: `GET /genre/populer/` (listing biasa, halaman 1) dipakai untuk rail "Sedang Populer". `xtab1` tetap ditampilkan sebagai rail "Featured" karena labelnya memang Featured.

## 4. Selector HTML

Kartu (`div.ml-item`, `parse/cards.ts`):
- link: `a.ml-mask[href]` (fallback `a[href]` pertama)
- judul: `a[title]` → `h2` → `img[alt]` → slug
- kualitas: `.mli-quality`
- rating: `.mli-rating` (angka pertama)
- durasi: `.mli-durasi` (digit saja)
- episode series: `.mli-eps` (buang prefix `Eps`)
- gambar: `img.mli-thumb` atau `img`, atribut `data-original` → `data-src` → `src` → `data-lazy-src`; nilai `data:` diabaikan
- tipe: path mengandung `/series/` → `series`, selain itu `movie`
- id: `data-movie-id` atau `{type}:{slug}`

Paginasi (`parsePaginated`):
- halaman aktif: `ul.pagination li.active a`
- total halaman: angka terbesar dari `ul.pagination a` (teks angka atau `href` `/page/{n}/`)
- `hasNext = page < totalPages`

Detail (`parse/detail.ts`):
- judul: `h3[itemprop="name"]` (`content` lalu teks), fallback `<title>` tanpa suffix `| REBAHIN...`
- rating: `[itemprop="ratingValue"]` (`content`/teks)
- poster: `meta[property="og:image"]`
- backdrop: `a.mvi-cover[style]` → `url(...)`; fallback poster
- sinopsis: `span[itemprop="reviewBody"]` (fallback `div[itemprop="description"]`); `h3, script, style, .sinop-id-flag` dibuang; paragraf yang dimulai `Nonton` dibersihkan, baris metadata (`Genre:`, `Actors:`, dst.) dan promo (`Jangan lupa`, `Download`, `Streaming`) dilewati
- trailer: `iframe[src]` dengan `youtube.com/embed/` atau `youtu.be/` → `trailerId`
- genre: `#mv-info a[href*='/genre/']`
- negara: `#mv-info a[href*='/country/']`
- pemain: `a[href*='/stars/']`; sutradara: `a[href*='/director/']`
- durasi/kualitas/rilis: paragraf `.mvic-info p, .mvici-right p, .mvici-left p` (`Duration: N`, `Quality: X`, `Release Date: Y`), fallback `#mv-info a[href*='/quality/']` dan `[itemprop="datePublished"]`
- play path: `a[href]` dengan `/{movie}/play/` atau series `.../watch/`
- related: kartu lain di halaman yang sama

Server play (`parse/episodes.ts`):
- semua `[data-iframe]`; nilai base64 di-decode UTF-8; hanya `http(s)://` valid dan unik
- badge kualitas: `small` di dalam elemen server
- episode series: `a.btn-eps[data-iframe]`, nomor dari angka di label, URL dinormalisasi dengan regex `(?:https?://)?([\w.-]+)/(player|embed)/([A-Za-z0-9_-]+)` karena sebagian nilai upstream rusak (`https:/https://host/player/x/other`). Urutan URL episode: host `199.87.210.226/player/` lebih dulu.

Static page (`parse/static.ts`): konten `.infopage .content` atau `.infopage`; `script, style, iframe, noscript, form, input, button, object, embed` dihapus; atribut `on*`, `style`, `data-*` dihapus; link upstream dipetakan (`/dmca/` → `/dmca`, dua artikel → `/tools/<slug>`), link lain ke upstream dihapus; gambar upstream dipetakan ke `/api/img?u=`.

## 5. Flow pencarian

- URL publik: `/search?q={query}&page={n}`.
- Upstream: halaman 1 `GET /?s={query}`; halaman berikutnya `GET /page/{n}/?s={query}`. Query di-trim, maksimal 80 karakter; nomor halaman di app dibatasi 1..50.
- Priority antrean `interactive` (2), TTL cache 5 menit dengan key `search:{query}:{page}`.
- Hasil di-parse dengan `parsePaginated`: semua `div.ml-item`, nomor halaman dari `ul.pagination li.active a`, total halaman dari tautan/angka `ul.pagination a`, `hasNext = page < totalPages`.
- Live suggest navbar: `GET /api/search?q={query}` → `getSearchData(query)` halaman 1 → potong 8 item pertama → `{ query, items }`. Query kosong → `{ query: "", items: [] }`; error upstream → item kosong (bukan 500).
- Input kosong di `/search` menampilkan empty state; query tanpa hasil menampilkan pesan dan tautan ke `/movies` dan `/tv-shows`.
- Script upstream hasil pencarian memakai form `GET` ke origin aktif dengan input `name="s"` (lihat halaman `/` sumber).

## 6. API internal BANGUNIN

Semua route `runtime = "nodejs"`, `dynamic = "force-dynamic"`.

### `GET /api/stream/{type}/{slug}?ep={n}&server={n}`

`type`: `movie` | `series`. `slug`: `[a-z0-9-]+`. `server` default 0.

Sukses `200`:
```json
{
  "playerUrl": "https://199.87.210.226/player/<id>",
  "streamUrl": "https://datura.groovy.monster/stream/variant/<token>",
  "mode": "hls",
  "image": "https://...",
  "tracks": [{ "kind": "captions", "file": "https://...", "label": "..." }],
  "labels": { "720": "720P HD", "480": "480P HQ" },
  "servers": [{ "index": 0, "label": "Server 1 · 720P", "host": "199.87.210.226" }],
  "serverIndex": 0
}
```
`mode: "file"` untuk server Abyss; `streamUrl` berupa `/api/abyss/stream?...`.
Galat: `400` tipe/slug invalid, `502` `{ "error": "..." }`.

Urutan kandidat server: host JuicyCodes (`199.87.210.226`, `178.211.139.171`, `95.214.52.215`) → Abyss (`abyssplayer.com`, `short.icu`, `short.ink`, `abysscdn.com`, `playembedapi.site`) → host lain. Embed YouTube disaring dari server. `server` memilih titik mulai; kandidat dicoba berurutan (`(start + offset) % n`), jadi `?server=0` pada judul yang server 1/2-nya rusak tetap jatuh ke server Abyss.

### `GET /api/hls/playlist?u={encoded}`

Hanya host `*.groovy.monster` dan `*.havanabrown.im` (https). Request upstream memakai header WebView (lihat §7), timeout 20 detik. `Set-Cookie` upstream disimpan di cookie jar dengan `sid` acak (`randomUUID` tanpa strip, TTL 1 jam).

Playlist ditulis ulang:
- setiap baris URI → `/api/hls/playlist?u=...&sid=...` bila berakhiran `.m3u8` atau mengikuti `#EXT-X-STREAM-INF`, selain itu `/api/hls/segment?u=...&sid=...`
- atribut `URI="..."` pada tag (mis. `#EXT-X-MAP`, `#EXT-X-KEY`) ikut diproksi
- `Content-Type: application/vnd.apple.mpegurl; charset=utf-8`, `Cache-Control: no-store`

Galat: `400` tanpa `u`, `403` host tidak diizinkan, `502` upstream gagal.

### `GET /api/hls/segment?u={encoded}&sid={sid}`

Meneruskan `Range` dari pemutar, menambahkan header WebView + cookie `sid`, timeout 90 detik. Mengembalikan status upstream `200`/`206`, `Content-Type`, `Content-Length`, `Content-Range`, `Accept-Ranges`, `Cache-Control: no-store`; body dialirkan (`upstream.body`).

### `GET /api/abyss/stream?u={encoded}` atau `?c={base64url}`

- `u`: URL MP4 langsung; host harus `*.sssrr.org` atau `*.abysscdn.com` (https, tanpa port/userinfo). `Range` diteruskan. 64 KiB pertama didekripsi saat streaming bila perlu (lihat `decoding.md`).
- `c`: JSON `{ md5, res, size, host }` base64url untuk rendisi part. Tiap part 2 MiB diambil lewat URL `/sora/` bertanda tangan; `Range` dari pemutar memotong byte yang dikirim. Header `Content-Length` dan `Content-Range` dihitung.

### `GET /api/img?u={encoded}`

Allowlist host: `image.tmdb.org`, `airkelapaasli.site`, `rebahinxxi3.website`, `rebahinxxi3.casa`, `www.airkelapaasli.site`. Cache memori 24 jam, 160 entri, dedupe in-flight, batas 3 fetch bersamaan. Content-Type harus `image/*`.

### `GET /api/search?q={query}`

Maks 80 karakter; mengambil `getSearchData(query)` halaman 1, mengembalikan `{ query, items }` dengan 8 item pertama. Galat upstream → `{ query, items: [] }`.

## 7. Header WebView dari sniff APK

Halaman player dan CDN stream memberi 403 bila `X-Requested-With` tidak dikirim.

Halaman player (`playerPageHeaders`):
```text
User-Agent: Mozilla/5.0 (Linux; Android 15; SM-A5560 Build/V417IR; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/110.0.5481.154 Safari/537.36
Accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7
Accept-Language: en-US,en;q=0.9
Referer: <base>/
X-Requested-With: com.example.rebahin
Sec-Fetch-Site: cross-site
Sec-Fetch-Mode: navigate
Sec-Fetch-Dest: iframe
Upgrade-Insecure-Requests: 1
```
Pengambilan halaman player memakai `https.request` dengan `rejectUnauthorized: false` karena host `199.87.210.226` mengirim rantai sertifikat tidak lengkap, timeout 20 detik, ikuti redirect maksimal 3 kali.

Playlist dan segmen HLS (`streamRequestHeaders`):
```text
User-Agent: <Android WebView UA di atas>
Accept: */*
Accept-Language: en-US,en;q=0.9
Origin: https://199.87.210.226
Referer: https://199.87.210.226/
X-Requested-With: com.example.rebahin
Sec-Fetch-Site: cross-site
Sec-Fetch-Mode: cors
Sec-Fetch-Dest: empty
```

Abyss CDN (`api/abyss/stream`): UA WebView, `Accept: */*`, `Accept-Language: en-US,en;q=0.9`, `Origin/Referer: https://player.abyssplayer.com/`, `Sec-Fetch-Site: cross-site`, `Sec-Fetch-Mode: cors`, `Sec-Fetch-Dest: empty`.

## 8. Alur resolve stream

`resolveStream(type, slug, episode, serverIndex)` di `lib/rebahin/stream.ts`:

1. Ambil halaman play (`/{slug}/play/` atau `/series/{slug}/watch/`) dengan prioritas interactive.
2. Kumpulkan server dari `[data-iframe]`; untuk series pilih tombol episode yang cocok (`ep`) atau episode pertama. Badge dari `small` elemen server.
3. Urutkan server (JuicyCodes dulu, Abyss terakhir).
4. Untuk tiap kandidat mulai dari `serverIndex`, panggil `resolvePlayer(url)` (cache 30 detik per URL):
   - **Abyss**: normalisasi short link ke `https://player.abyssplayer.com/{slug}` → fetch halaman → `datas = "..."` base64 → dekripsi `media` → pilih rendisi → `mode: "file"`, URL `/api/abyss/stream?...`.
   - **JuicyCodes**: fetch halaman player → `extractPlayerConfig` (`_juicycodes` → JSON `var config = {...}`) → `sources.file` harus https dan host stream diizinkan. Bila config gagal dan halaman memuat `Video is not ready`, lempar pesan "Server ini belum menyiapkan video untuk judul ini". Bila halaman hanya wrapper, ikuti `iframe[src]` satu kali. `tracks` diambil dari array `tracks` yang URL-nya https.
5. Untuk kandidat HLS, `probeHlsPlayable(streamUrl)` mengambil segmen pertama (64 KiB) dan memeriksa SPS H.264. Hasil `false` → kandidat dilewati; `null` (gangguan jaringan) → dianggap bisa diputar. Hasil di-cache 10 menit per `playerUrl`.
6. Kembalikan config + `servers` + `serverIndex` kandidat yang dipakai. Bila semua kandidat HLS rusak → error "Server video judul ini sedang rusak di sumbernya...". Bila semua kandidat gagal karena alasan lain → error terakhir.

Alur di halaman watch (`app/watch/[type]/[slug]/page.tsx`):
- `resolveStream` paralel dengan `getTitleDetail` dan `getSeriesEpisodes`.
- `mode === "file"` → `playlistUrl = streamUrl`; selain itu → `/api/hls/playlist?u=<streamUrl>`.
- Gagal → halaman status dengan tombol Coba Lagi, Kembali ke Detail, Tonton Trailer (bila `trailerId` ada), Beranda.
- Pesan upstream `403/5xx` diterjemahkan menjadi "Server sumber sedang sibuk atau menolak permintaan...".

## 9. Hash HLS dari JuicyCodes

Playlist hasil decode adalah HLS VOD dengan `#EXT-X-BYTERANGE`; tidak ada `#EXT-X-KEY`, `#EXT-X-MAP`, `#EXT-X-DISCONTINUITY`, maupun `#EXT-X-STREAM-INF` (media playlist langsung). Satu URL `/stream/{token}` melayani seluruh file dengan `Range`; tiap baris segmen punya token sendiri. Halaman `club-kid-2026`: 729 segmen, total 1.222.057.904 byte, durasi 7298,56 detik, ukuran segmen 37 KB–6,66 MB (4 segmen > 4,5 MB).

Header `Range` diteruskan; segmen 206 dengan `Content-Range` upstream. Playlist tidak diubah urutannya, hanya URI yang diproksi.

## 10. Data dan hasil scan

- Daftar film: `/movies` halaman 1–18 berisi 887 slug unik; halaman setelahnya berulang. Scan resolusi stream: 853 `200`, 34 `502`.
- Dari 34 gagal: 12 pulih saat diulang (520 sementara), 21 judul memang tidak punya `data-iframe` (`data-iframe=""`) dan 16 di antaranya punya trailer YouTube, 1 kena challenge Cloudflare 403 (`dune-part-three-2026`).
- Sampel probe SPS 100 film: 31 HLS punya SPS, 62 HLS tanpa SPS, 5 mode file, 2 error 502.
- Kualitas sumber: badge 720p/720P dominan, CAM/HD CAM untuk rilis baru, 480P ada di config JuicyCodes (`labels`), tidak ada 1080p di katalog yang di-scan.
- Series: 455 slug dari 24 halaman `/tv-shows`; 40 slug pertama: 38 `200`, 2 gagal 520.
