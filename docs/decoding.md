# Decoding — payload player, HLS, SPS, dan Abyss

Dokumen ini menjelaskan setiap payload yang di-decode BANGUNIN, asal datanya, dan formatnya. Semua contoh host/token ditulis sebagai placeholder; token asli berumur pendek.

## 1. Alur dari halaman play ke stream

```text
GET /{slug}/play/  (film)   atau   GET /series/{slug}/watch/  (series)
  └─ elemen server: <a ... data-iframe="<base64>">...<small>720P</small></a>
       └─ base64 decode → https://<player-host>/player/<code>  atau  /embed/<code>
            ├─ player JuicyCodes (199.87.210.226, 178.211.139.171, 95.214.52.215)
            │    └─ halaman HTML berisi _juicycodes("..."+"..."+...)
            │         └─ decodeJuicyPayload → "var config = {...}"
            │              └─ JSON: sources.file = https://datura.groovy.monster/stream/variant/<token>
            │                   └─ HLS media playlist (EXT-X-BYTERANGE)
            └─ player Abyss (player.abyssplayer.com, short.icu, short.ink)
                 └─ halaman HTML berisi datas = "<base64 JSON>"
                      └─ JSON: { slug, md5_id, user_id, media }
                           └─ media didekripsi AES-256-CTR → daftar rendisi MP4
```

`parsePlayServers()` mengambil semua `[data-iframe]`; `parseEpisodes()` mengambil `a.btn-eps[data-iframe]` untuk series dan mengambil URL `player|embed` dari string hasil decode (regex toleran terhadap prefix rusak seperti `https:/https://...`).

## 2. Payload JuicyCodes (`lib/rebahin/decode.ts`)

### 2.1 Ekstraksi

HTML halaman player memuat pemanggilan `_juicycodes(...)` yang argumennya beberapa literal string dipecah dan disambung. `extractEncodedPayload()`:
1. cari `_juicycodes(`
2. scan argumen dengan state string/escape dan kedalaman kurung sampai `)` penutup
3. ambil semua literal `"..."` atau `'...'`; unescape dengan `JSON.parse("\"...\"")` lalu fallback regex `\uXXXX`
4. gabungkan semua literal menjadi satu string `encoded`

### 2.2 Algoritma decode

`decodeJuicyPayload(encoded)`:

1. `encoded` minimal 8 karakter.
2. Tiga karakter terakhir adalah salt: `salt = int(concat(charCode(c) - 100))`. Contoh `"4>?"` → `"456"`.
3. `body = encoded[0:-3]`; ganti `_`→`+` dan `-`→`/`, tambah padding `=`, decode base64 → string latin1 `raw`.
4. Tiap karakter `raw` harus ada di `SYMBOL_MAP = ["`","%","-","+","*","$","!","_","^","="]`; indeksnya (0–9) disambung menjadi deret digit.
5. Deret digit dipecah per 4 digit; tiap grup `g` menghasilkan satu karakter: `charCode = (int(g) % 1000) - salt`.

Output berupa JavaScript `var config = {...}; ...`.

### 2.3 Ambil JSON

`extractJsonObject()` mencari `var config =` (atau `=`), lalu mencocokkan `{...}` dengan state string/escape sampai kurung seimbang. `JSON.parse` hasilnya menjadi `JuicyConfig`:

```json
{
  "width": "100%",
  "image": "https://<host>/images/<token>/thumbnail.jpg",
  "aspectratio": "16:9",
  "pipIcon": "disabled",
  "tracks": [
    { "kind": "captions", "label": "Club Kid (2026)", "default": true, "file": "https://<host>/subtitle/<token>" },
    { "kind": "thumbnails", "file": "https://<host>/.../<token>" }
  ],
  "sources": {
    "order": "asc",
    "labels": { "720": "720P HD", "480": "480P HQ" },
    "type": "application/x-mpegURL",
    "file": "https://datura.groovy.monster/stream/variant/<token>"
  }
}
```

Field yang dipakai: `sources.file` (HLS), `image`, `tracks` (hanya URL `https://`), `sources.labels` (peta kualitas, dipakai untuk info). Hanya `sources.file` yang dikirim ke pemutar; varian 480 tidak punya URL terpisah di config.

Host stream yang diizinkan: akhiran `.groovy.monster` dan `.havanabrown.im` (`allowedStreamHost`).

### 2.4 Hasil decode nyata

Untuk `club-kid-2026` (server 1): `sources.file` → `https://datura.groovy.monster/stream/variant/<token>`, playlist 729 segmen, `#EXT-X-BYTERANGE`, `#EXT-X-ENDLIST`, VOD, total 1.222.057.904 byte. Tiap segmen punya token sendiri di URL yang sama bentuknya; header `Range: bytes=<offset>-<end>` menentukan byte yang dikirim.

### 2.5 Verifikasi

- `decodeJuicyPayload` diuji terhadap halaman player nyata: output `var config = {...}` lalu `JSON.parse` berhasil.
- Segmentasi playlist diuji dengan memotong segmen pertama 64 KiB dan membandingkan byte hasil decode; byte dari proxy sama dengan byte upstream (`same bytes? True`).

## 3. SPS/PPS dan bug frame-stuck

### 3.1 Gejala

Untuk banyak judul baru (sampel 100 film: 62 dari 93 HLS), video `hls.js` berjalan tetapi hanya audio:
- `video.currentTime` maju, `readyState 4`, `video.error null`
- `video.getVideoPlaybackQuality().totalVideoFrames = 0`, `videoWidth = 0`
- `ffmpeg` pada segmen TS: `non-existing PPS 0 referenced`, `frames decoded = 0`
- player embed resmi di `199.87.210.226` juga gagal identik di Chrome headless → masalah di encode sumber, bukan proxy.

### 3.2 Isi segmen

Segmen TS (188-byte packet) berisi PID 256 (H.264) dan 257 (AAC). Setelah ekstraksi elementary stream:
- slice NAL disimpan dengan **4-byte length prefix (AVCC)**, dicampur AUD dengan Annex-B start code (`00 00 00 01 09 f0`); contoh awal segmen: `00000001 09f0 | 00000001 06 ... | 000000d0 65 ...`
- tidak ada NAL SPS (7) / PPS (8) dengan `00 00 01 67`/`00 00 00 01 67` di segmen mana pun; pencarian di 0/100/400/800/1000+ MB juga kosong
- segmen 1 dimulai dengan length prefix slice (`00 00 d5 bd 65 ...`, 54717 byte) yang awalnya ada di segmen 0 — BYTERANGE memotong MPEG-TS di tengah PES/NAL
- sebagian segmen punya pola yang mirip SPS secara kebetulan (`00 00 01 67` di dalam payload) tetapi `profile_idc`-nya tidak valid (mis. 103/0x01/0x9e), bukan SPS

Akibatnya `hls.js` (transmuxer TS→MP4) tidak bisa membangun init segment dengan `avcC` yang valid dan tidak ada frame yang didecode.

### 3.3 Probe SPS (`lib/rebahin/hlsProbe.ts`)

`probeHlsPlayable(streamUrl, headers)`:
1. `loadMediaPlaylist` mengikuti `#EXT-X-STREAM-INF` maksimal 2 tingkat ke media playlist pertama.
2. Bila ada `#EXT-X-MAP:URI="..."`, fetch init segment dan cek keberadaan box `avcC`/`hvcC`.
3. Selain itu ambil segmen pertama: baca `#EXT-X-BYTERANGE:<len>@<offset>`, fetch `Range: bytes=<offset>-<offset+min(len,65536)-1>`; default 64 KiB.
4. `hasAnnexBSps(buf)`: cari `00 00 01` atau `00 00 00 01`, lalu byte `0x67` diikuti `profile_idc` yang valid: `44, 66, 77, 83, 86, 88, 100, 110, 118, 122, 128, 134, 135, 138, 139, 244`.
5. Return `true` (SPS ada), `false` (tidak ada), `null` (gangguan jaringan/timeout, dianggap tidak terbukti rusak).

`resolveStream()` melewati kandidat dengan hasil `false` dan mencoba server berikutnya; hasil disimpan di cache 10 menit per `playerUrl`. Watchdog di `WatchClient` memeriksa `video.videoWidth` dan `totalVideoFrames` 1 detik setelah `currentTime >= 2`; bila tidak ada gambar, player dihentikan dan pengguna diarahkan ke server lain.

### 3.4 Contoh angka probe (100 film)

| Hasil | Jumlah |
| --- | --- |
| HLS dengan SPS (`true`) | 31 |
| HLS tanpa SPS (`false`) | 62 |
| Mode file Abyss | 5 |
| Error 502 | 2 |

Judul dengan HLS rusak dan server Abyss: `resolveStream()` mengembalikan `mode: "file"` dengan `serverIndex` server Abyss. Judul yang hanya punya HLS rusak: `502` dengan pesan yang menyebut server sumber rusak.

## 4. Player Abyss (`lib/rebahin/abyss.ts`)

### 4.1 Payload `datas`

Halaman embed (`https://player.abyssplayer.com/<slug>` atau short link `short.icu`/`short.ink` yang dinormalisasi) memuat:

```text
datas = "<base64>"
```

`parseAbyssDatas()` decode base64 → JSON `{ slug, md5_id, user_id, media }` (`media` string latin1).

### 4.2 Kunci dan dekripsi `media`

- `seed = "<user_id>:<slug>:<md5_id>"`
- `key = ASCII(MD5(seed) hex)` (32 byte), `iv = key[0..16]`
- AES-256-CTR, counter awal = `iv` sebagai big-endian 128-bit; untuk offset byte `off` counter = `iv + floor(off/16)`, skip `off % 16` byte keystream
- `media` didekripsi pada offset 0 → JSON `mp4: { sources, domains, ... }`

`sources[]` berisi rendisi: `res_id`, `size`, `codec`, `url` + `path` (single file), atau `res_id` + `size` + `sub` (part). Pemilihan: `res_id` terbesar; bila sama, non-AV1 lebih dulu (`betterRendition`).

### 4.3 Dua mode rendisi

**Single file** (`kind: "single"`): URL `url + "/" + path`, host harus `*.sssrr.org` atau `*.abysscdn.com`. File MP4 di CDN ini hanya 64 KiB pertamanya yang terenkripsi.
- kunci file: `filename = basename(pathname URL)`; `seed = filename`; `key = ASCII(MD5(filename) hex)`; `iv = key[0..16]`
- proxy `/api/abyss/stream?u=<url>` meneruskan `Range`, dan untuk byte < 65536 menjalankan decipher AES-256-CTR pada offset yang diminta (counter dishift sesuai offset).

**Part /sora/** (`kind: "chunk"`): ukuran part 2 MiB (`ABYSS_PART_SIZE`). Tiap part diambil dari URL bertanda tangan:
- `path = "/mp4/{md5}/{res}/{size}/{min(size,2MiB)}/{index}"`
- kunci part: `digits = byte-digit dari str(size)` → `MD5(digits)` hex ASCII → `key`; `iv = key[0..16]`
- `inner = base64(AES-256-CTR(path))` tanpa padding, lalu `token = base64(inner)` tanpa padding
- URL: `https://{host}/sora/{size}/{token}`
- host dipilih: `domains` yang mengandung `sub`; fallback `domains[size % domains.length]`

Proxy `/api/abyss/stream?c=<base64url {md5,res,size,host}>` menyajikan stream dengan `Content-Length` dan `Content-Range` dihitung, mengambil satu part 2 MiB per `pull` dari `ReadableStream` dan memotongnya sesuai `Range` pemutar.

### 4.4 Allowlist

Hanya URL `https`, tanpa port/username/password, host berakhiran `.sssrr.org` atau `.abysscdn.com`, karakter host `[a-z0-9-]`. Player host Abyss: `*.abyssplayer.com`, `*.abysscdn.com`, `*.playembedapi.site`, host yang mengandung `abyss`, `short.icu`, `short.ink`.

## 5. Catatan keamanan decode

- Semua fetch halaman player memakai `https.request` dengan `rejectUnauthorized: false` karena rantai sertifikat host player tidak lengkap; hanya untuk halaman player publik, bukan untuk data pengguna.
- Proxy segmen, playlist, gambar, dan Abyss memvalidasi host tujuan (allowlist di masing-masing route) sebelum fetch.
- `_juicycodes` dan `datas` didekode di server; browser hanya menerima URL proxy internal.
- Tidak ada token/secret yang disimpan di repo; cookie sid hanya hidup di memori proses (TTL 1 jam).
