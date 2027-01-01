# Rebahin upstream: capture notes, endpoints, selectors, and internal APIs

This document describes every Rebahin endpoint, header, HTML selector, and internal API used by BANGUNIN, together with the evidence behind each rule.

## 1. Where the knowledge came from

Two sources were used, and each behavior in this document is backed by at least one of them:

1. **Android app traffic** — the Rebahin Android client (`com.example.rebahin`, an Android WebView wrapper) was run on an emulator with an intercepting proxy and Chrome DevTools attached. Requests from the WebView carried the app's own `User-Agent` and `X-Requested-With: com.example.rebahin`. This identified:
   - the active-domain resolver (`testapk.xyz/get_link_alamat.php`);
   - the play pages and the base64 `data-iframe` attribute on server buttons;
   - the JuicyCodes player page and its `_juicycodes(...)` payload;
   - the HLS CDN (`*.groovy.monster`), its request headers, and its `EXT-X-BYTERANGE` playlists;
   - the Abyss player (`player.abyssplayer.com`, short links `short.icu`/`short.ink`) and its `datas` payload.
2. **Public website HTML** — page markup for lists, detail pages, search, static pages, and home tabs was re-fetched from the live site and compared with what the app receives. Selectors were taken from the server-rendered HTML, not from browser DOM after JavaScript rewriting.

Requests made with only a desktop browser `User-Agent` (no `X-Requested-With`) are rejected with `403` by the player hosts and the stream CDN. That is why the headers in §8 are reproduced exactly.

All upstream links, including links inside fetched HTML (`href`, `src`, `canonical`, inline `style` URLs), are normalized to the active origin (§2). Rebahin rotates domains; hard-coded links to old hosts appear throughout its HTML and in its static assets.

## 2. Domain resolution and URL normalization

| Item | Value | Notes |
| --- | --- | --- |
| Domain resolver | `GET https://testapk.xyz/get_link_alamat.php` | Returns a JSON array; `alamat_url` is the active origin. Sent with a desktop Chrome UA and `Accept: application/json,text/plain,*/*`. Cached for 15 minutes. |
| Fallback origin | `https://airkelapaasli.site` | Used when the resolver fails, times out (10 s), returns non-2xx, or returns an empty `alamat_url`. |
| Environment override | `REBAHIN_BASE_URL` | If set (trailing slashes trimmed), the resolver is skipped entirely. |
| Legacy hosts | `rebahinxxi3.website`, `rebahinxxi3.casa` | Treated as the same site. Any upstream-host URL is rewritten to the active origin with path/query/hash preserved (`normalizeUpstreamUrl`, `toUpstreamPath`). |
| In-site link form | path only (`/movies/`, `/title-slug/`) | `toUpstreamPath` returns the pathname for any upstream host; BANGUNIN renders local routes. |

A URL whose host is not an upstream host is left untouched (for example `image.tmdb.org`). The active origin is resolved per process; the cache is in memory (see §3).

Image URLs from old hosts (`rebahinxxi3.website/wp-content/uploads/...`) return `403` when fetched directly from the server. They are rewritten to the active origin first, then proxied through `/api/img`.

## 3. Request discipline

`fetchUpstreamHtml(pathOrUrl, { priority })` in `src/lib/rebahin/client.ts` is the only way HTML is fetched from the upstream origin.

- **Concurrency**: at most `MAX_CONCURRENT = 4` upstream requests in flight per Node process. Requests beyond the limit wait in a queue.
- **Queue priority**:
  - `0` `bulk` — home rails, list/category pages.
  - `1` `user` — detail pages, episode lists.
  - `2` `interactive` — search, play pages (watch/stream resolution).
  The queue is sorted by priority on every insertion. This prevents the ~17 home-tab requests from delaying a search or a Play click.
- **Retries**: up to 5 attempts with delays `0, 400, 900, 1600, 2500` ms plus jitter up to 250 ms. HTTP `404`/`410` stop retrying immediately. Each attempt has a 20 s timeout (`AbortSignal.timeout`).
- **Fetch options**: `cache: "no-store"`, `redirect: "follow"`. Request headers: desktop Chrome UA (`DESKTOP_UA`), `Accept-Language: id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7`, `Referer: <base>/`.
- **Why 4**: the origin is a Cloudflare-fronted WordPress site that starts returning `520`/`522` when hit with too many parallel requests (the home page needs 1 HTML page + 17 tab files). The limiter keeps it under that threshold.

### Memory cache (`src/lib/rebahin/cache.ts`)

In-memory TTL cache, keyed per resource. Values are kept after expiry as a stale fallback.

| Key | TTL |
| --- | --- |
| `rebahin:baseUrl` (domain) | 15 min |
| `home:v2` | 10 min |
| `list:<path>` | 10 min |
| `detail:<type>:<slug>` | 30 min |
| `episodes:<slug>` | 30 min |
| `search:<query>:<page>` | 5 min |
| `static:<path>` | 60 min |
| `player:<playerUrl>` and `playpage:<type>:<slug>:<ep>` | 30 s (`TTL.stream`) |
| `hlsprobe:<playerUrl>` | 10 min (defined in `stream.ts`) |

Behavior:

- Concurrent requests for the same key share one in-flight promise (dedupe).
- Errors are never stored.
- Page-level entries (`ttl >= 60 s`) are served **stale while the refresh runs in the background** — repeat visits answer immediately even when upstream is slow.
- Shorter-lived entries (search, stream, probe) return the fresh value, or the stale value if the refresh fails.
- Empty episode parses are not cached (`getSeriesEpisodes` throws instead), so a transient error page does not poison the cache.

## 4. Upstream paths

| BANGUNIN route | Upstream request | Pagination |
| --- | --- | --- |
| `/` | `GET /` + 17 AJAX tab files | — |
| `/movies` | `GET /movies/` | `/movies/page/{n}/` |
| `/tv-shows` | `GET /series/` | `/series/page/{n}/` |
| `/genre/{slug}` | `GET /genre/{slug}/` | `/genre/{slug}/page/{n}/` |
| `/country/{slug}` | `GET /country/{slug}/` | `/country/{slug}/page/{n}/` |
| `/year/{year}` | `GET /release-year/{year}/` | `/release-year/{year}/page/{n}/` |
| `/quality/{quality}` | `GET /quality/{slug}/` | `/quality/{slug}/page/{n}/` |
| `/search?q=` | `GET /?s={q}` | `/page/{n}/?s={q}` |
| Movie detail | `GET /{slug}/` | — |
| Series detail | `GET /series/{slug}/` | — |
| Movie play page | `GET /{slug}/play/` | — |
| Series play page | `GET /series/{slug}/watch/` | — |
| DMCA | `GET /dmca/` | — |
| Tools | `GET /tutorial-download-internet-download-manager/`, `GET /mengatasi-pemblokiran-internet-sehat/` | — |

Genre slugs may contain a slash (`drama/series-malaysia`). `getCategoryPage` encodes each path segment separately, keeping `/`. Year slugs are validated as four digits. Pages in BANGUNIN are clamped to `1..50` for search.

`listPathWithPage(basePath, page)` returns `basePath` for page 1 and `<basePath>/page/<n>/` afterwards, trimming trailing slashes first.

## 5. Home page composition

The home page is assembled from the initial `/` document and AJAX fragments:

- **Initial document**: cards rendered in the default section are parsed as the `Baru Upload` rail (newest uploads). Tab labels are extracted from `a[onclick]` attributes containing `getContent('...')`.
- **Tabs**: each tab is fetched from `GET /wp-content/themes/indoxxi/ajax-top-{id}.php`. The JS function `getContent(e)` on the home page calls these files directly. If a label is missing from the page, `FALLBACK_TAB_LABELS` is used.

| Tab ID | Label | Tab ID | Label |
| --- | --- | --- | --- |
| `xtab1` | Featured | `mtab1` | Jepang |
| `xtab2` | Film Terbaru | `mtab2` | Korea |
| `xtab3` | Romance | `mtab3` | Thailand |
| `xtab4` | Drama | `mtab4` | Horror |
| `xtab5` | Action | `mtab5` | Coming Soon |
| `xtab6` | Sci-Fi | `stab1` | TV Series Terbaru |
| `stab2` | Anime Series | `stab3` | Drakor Series |
| `stab4` | West Series | `stab5` | China Series |
| `stab6` | Japan Series | | |

- **Sedang Populer**: ordering comes from `GET /genre/populer/` page 1 (the source's real popularity listing), ranked, top 10. `xtab1` is labelled Featured on the source and is kept under that name, not relabelled as popular.
- **Hero**: the first five cards of `xtab1` (or of `populer` / `baru-upload` if `xtab1` fails). For each card, `getTitleDetail` is requested in parallel and merged with the card; failed details are skipped.
- Rails with fewer than 4 cards are dropped; cards are deduplicated by `type:slug` within each rail. The 17 tab fetches are `Promise.allSettled`, so one failing tab does not break the page.

## 6. HTML selectors and parse rules

All text goes through `cleanText()` (non-breaking spaces → space, whitespace collapsed, trimmed). Ratings use the first number match.

### Cards (`parseCards`)

Scope selector is `div.ml-item` (optionally inside a parent scope).

| Field | Source | Fallback chain |
| --- | --- | --- |
| link | `a.ml-mask[href]` | first `a[href]` in the item |
| slug | last path segment of the link | skipped when empty |
| type | pathname contains `/series/` → `series` | otherwise `movie` |
| title | `a.ml-mask[title]` | `h2` text → `img[alt]` → slug |
| quality | `.mli-quality` text, uppercased | — |
| rating | `.mli-rating` text, first number | — |
| duration | `.mli-durasi` text, digits only | — |
| episodes (series) | `.mli-eps`, stripped of leading `Eps` | — |
| image | `img.mli-thumb` or first `img`: `data-original` → `data-src` → `src` → `data-lazy-src` | `data:` URLs dropped; wrapped in `/api/img?u=` |
| id | `data-movie-id` attribute | `{type}:{slug}` |

Cards are deduplicated by `type:slug` within one parse.

### Pagination (`parsePaginated`)

- Active page: `ul.pagination li.active a`.
- Total pages: largest integer found among `ul.pagination a` (visible number or `/page/{n}/` in `href`).
- `hasNext = page < totalPages`.

### Detail page (`parseDetail`)

| Field | Source / rule |
| --- | --- |
| title | `h3[itemprop="name"]` `content` attr first, then text split at double spaces or rating marker; fallback `<title>` with `\| REBAHIN...` suffix removed; fallback slug |
| rating | `[itemprop="ratingValue"]` `content` or text |
| poster | `meta[property="og:image"]` |
| backdrop | inline `style` on `a.mvi-cover` matched with `url(...)`; falls back to poster |
| synopsis | `span[itemprop="reviewBody"]` (fallback `div[itemprop="description"]`), `h3/script/style/.sinop-id-flag` removed, paragraphs starting with `Nonton` normalized, metadata lines (`Genre:`, `Actors:`…) and promo lines (`Jangan lupa`, `Download`, `Streaming`) skipped |
| trailer | `iframe[src]` containing `youtube.com/embed/` or `youtu.be/` → `trailerId` |
| genres | `#mv-info a[href*='/genre/']` |
| countries | `#mv-info a[href*='/country/']` |
| cast | `a[href*='/stars/']` |
| directors | `a[href*='/director/']` |
| duration / quality / release date | `.mvic-info p, .mvici-right p, .mvici-left p` labels `Duration:`, `Quality:`, `Release Date:`; fallbacks: `#mv-info a[href*='/quality/']`, `[itemprop="datePublished"]` |
| play path | first `a[href]` matching `/{movie}/play/` or a series path ending `/watch/` |
| related | other cards on the same page |

**Known upstream defect**: some old detail pages emit a truncated backdrop URL such as `background-image:url(https://image.tmdb.org/t/p/w780)` — a size segment with no filename. `imgProxy` rejects URLs whose last path segment is `wNNN` or `original`, so no `/api/img` request with a guaranteed 404 is emitted and the poster/backdrop chain falls through to a valid image.

### Play servers (`parsePlayServers`, `parseEpisodes`)

- Servers are every element with a non-empty `data-iframe` attribute. The value is decoded as base64 (UTF-8); only `http(s)://` URLs are kept, deduplicated.
- Quality badge: text of the `<small>` element inside the same server element.
- Series episodes: `a.btn-eps[data-iframe]`; the episode number is the integer in the button label. Because some `data-iframe` values on episode buttons are malformed (for example `https:/https://host/player/x/other`), episode URLs are re-extracted with the tolerant pattern `(?:https?://)?([\w.-]+)/(player|embed)/([A-Za-z0-9_-]+)` and rebuilt as `https://<host>/<player|embed>/<code>`. Hosts on `199.87.210.226` are ordered first.

### Static pages (`parseStaticPage`)

- Content root: `.infopage .content` or `.infopage`.
- Removed elements: `script`, `style`, `iframe`, `noscript`, `form`, `input`, `button`, `object`, `embed`.
- Removed attributes: `on*`, `style`, `data-*`.
- Links:
  - `/dmca/` → local `/dmca`; the two tool articles map to `/tools/<slug>`.
  - Any other link pointing at an upstream host is stripped (no `href`), along with `target`.
  - `javascript:` and `data:` links lose `href`.
- Images: `src`/`data-src` pointing at the active/legacy upstream hosts or `image.tmdb.org` becomes `/api/img?u=<encoded>`; any other image is removed. `width`/`height` attributes are dropped so CSS controls sizing.

## 7. Search flow

- Public URL: `/search?q={query}&page={n}`.
- Upstream: page 1 is `GET /?s={query}`; subsequent pages are `GET /page/{n}/?s={query}` (`URLSearchParams` encodes the query).
- Query is trimmed; empty query returns an empty result immediately without an upstream call. The API endpoint caps the query at 80 characters; the UI clamps pages to `1..50`.
- Priority: `interactive` (2). Cache TTL: 5 minutes, key `search:{query}:{page}`.
- Result parsing uses `parsePaginated` (§6).
- Live suggest: `GET /api/search?q=...` calls `getSearchData(query)` page 1, slices the first 8 cards, returns `{ query, items }`. Errors return `{ query, items: [] }` (HTTP 200), never a 500.
- Empty query on `/search` renders the empty state; a query with zero items shows a message with links to `/movies` and `/tv-shows`.

## 8. Request headers captured from the app

### Player page (`playerPageHeaders`)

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

Player pages are fetched with `https.request` and `rejectUnauthorized: false` because `199.87.210.226` serves an incomplete certificate chain. Redirects are followed up to 3 times; timeout is 20 s. The same helper is used for Abyss embed pages.

### HLS playlist and segments (`streamRequestHeaders`)

```text
User-Agent: <Android WebView UA above>
Accept: */*
Accept-Language: en-US,en;q=0.9
Origin: https://199.87.210.226
Referer: https://199.87.210.226/
X-Requested-With: com.example.rebahin
Sec-Fetch-Site: cross-site
Sec-Fetch-Mode: cors
Sec-Fetch-Dest: empty
```

Without `X-Requested-With` the CDN returns `403`.

### Abyss CDN (`/api/abyss/stream`)

```text
User-Agent: <Android WebView UA above>
Accept: */*
Accept-Language: en-US,en;q=0.9
Origin: https://player.abyssplayer.com
Referer: https://player.abyssplayer.com/
Sec-Fetch-Site: cross-site
Sec-Fetch-Mode: cors
Sec-Fetch-Dest: empty
```

### Playlist cookie jar (`src/lib/rebahin/cookies.ts`)

`/api/hls/playlist` creates a random `sid` (`crypto.randomUUID()` without dashes) for each fetched playlist and stores every `Set-Cookie` name/value from the upstream response in a process-memory jar keyed by `sid` (TTL 1 hour, pruned lazily). Segment, key, and variant-playlist URLs are rewritten with `&sid=<sid>`. `/api/hls/segment` attaches the stored cookies as a `Cookie` header alongside the WebView headers. Nothing is persisted to disk.

## 9. Stream resolution

`resolveStream(type, slug, episode?, serverIndex = 0)` in `src/lib/rebahin/stream.ts`.

1. Fetch the play page (`/{slug}/play/` or `/series/{slug}/watch/`) at `interactive` priority; cached 30 s per `type:slug:episode`.
2. Collect servers from `[data-iframe]`; for a series, use the URLs attached to the episode button whose number matches `ep`, or the first episode when `ep` is absent. Music/YouTube embeds are removed (they are trailers, not players). Server badges come from the `<small>` elements.
3. Candidate ordering: JuicyCodes hosts (`199.87.210.226`, `178.211.139.171`, `95.214.52.215`) first, then Abyss hosts (`abyssplayer.com`, `abysscdn.com`, `playembedapi.site`, anything containing `abyss`, `short.icu`, `short.ink`), then any other host. Embed URLs submitted by the play page are normalized.
4. `serverIndex` selects the starting candidate; the resolver tries `(start + offset) % n` for every candidate. A server that fails for any reason falls through to the next, so `?server=0` on a title whose HLS encodes are broken still lands on a working Abyss server.
5. `resolvePlayer(url)` (cached 30 s per URL):
   - **Abyss**: `abyssEmbedUrl` maps short links to `https://player.abyssplayer.com/<slug>`; fetch page → `parseAbyssDatas` → `decryptAbyssMedia` → `pickAbyssStream`; result `mode: "file"` with `streamUrl` = `/api/abyss/stream?u=...` (single-file) or `/api/abyss/stream?c=<base64url JSON>` (chunked). See `decoding.md` §6.
   - **JuicyCodes**: fetch player page; `extractPlayerConfig` decodes `_juicycodes` to `var config = {...}`. If the page contains `Video is not ready`, throw `Server ini belum menyiapkan video untuk judul ini`. If the page is only a wrapper, follow its `iframe[src]` once and decode again. `sources.file` must be `https` and on an allowed stream host (`.groovy.monster`, `.havanabrown.im`). `tracks` keeps only `https://` URLs. Result `mode: "hls"` (default) with the upstream playlist URL.
6. **HLS sanity probe**: for HLS candidates, `probeHlsPlayable` fetches the first 64 KiB of the first segment and checks for an H.264 SPS NAL with a valid `profile_idc` (see `decoding.md` §4). `false` (broken encode) skips the candidate and continues; `null` (network error) is treated as "not proven broken" and the candidate is used. Result cached 10 min per `playerUrl`.
7. Returns `{ playerUrl, streamUrl, mode?, image?, tracks, labels?, servers, serverIndex }`. If every candidate is rejected by the probe, the error is `Server video judul ini sedang rusak di sumbernya (gambar tidak bisa diputar). Coba lagi beberapa saat lagi.`. Otherwise the last error is returned. A play page with no server at all yields `Sumber ini tidak menyediakan server video untuk judul ini (mungkin hanya trailer)`.

Watch page (`src/app/watch/[type]/[slug]/page.tsx`):

- `resolveStream`, `getTitleDetail`, and `getSeriesEpisodes` run in parallel (settled results; a failing detail does not block playback).
- `mode === "file"` → `playlistUrl = stream.streamUrl`; otherwise `/api/hls/playlist?u=<encoded streamUrl>`.
- If resolution fails, the page renders the error state with buttons **Coba Lagi** (reload watch route with the same `ep`), **Kembali ke Detail**, **Tonton Trailer** (when `detail.trailerId` exists), and **Beranda**. Messages mentioning `403`/`5xx` from upstream are rewritten to `Server sumber sedang sibuk atau menolak permintaan. Coba lagi beberapa saat lagi.`
- Poster preference: `detail.backdrop ?? detail.poster ?? stream.image`.

## 10. Internal API

All routes declare `runtime = "nodejs"` and `dynamic = "force-dynamic"`.

### `GET /api/stream/{type}/{slug}?ep={n}&server={n}`

- `type`: `movie` | `series` (else `400`). `slug`: `/^[a-z0-9-]+$/i` (else `400`). `server` default `0`; `ep` only used for series.
- `200` body:

```json
{
  "playerUrl": "https://199.87.210.226/player/<id>",
  "streamUrl": "https://<stream-host>/stream/variant/<token>",
  "mode": "hls",
  "image": "https://...",
  "tracks": [{ "kind": "captions", "file": "https://...", "label": "..." }],
  "labels": { "720": "720P HD", "480": "480P HQ" },
  "servers": [{ "index": 0, "label": "Server 1 · 720P", "host": "199.87.210.226" }],
  "serverIndex": 0
}
```

`mode` is omitted for HLS (the default); `mode: "file"` means `streamUrl` is an internal `/api/abyss/stream?...` URL. `label` is `<base label> · <badge>` when the upstream server element had `<small>`; base labels come from host (`199.87.210.226` → Server 1, `178.211.139.171` → Server 2, `95.214.52.215` → Server 3), else `Server {index+1}`.

- `502` `{ "error": "<message>" }` for every resolution failure (including upstream 403/5xx).

### `GET /api/hls/playlist?u={encoded}`

- `u` required (`400` if missing), `https` and allowed host suffix `.groovy.monster` / `.havanabrown.im` (`403` otherwise).
- Fetch with `streamRequestHeaders`, timeout 20 s, `redirect: "follow"`. Non-2xx → `502`.
- Creates `sid`; stores upstream `Set-Cookie`s in the jar.
- Rewrites every playlist line:
  - Comment lines: `URI="..."` attributes (e.g. `#EXT-X-MAP`, `#EXT-X-KEY`) are rewritten with the same rule.
  - URI lines: `.m3u8` (or the line after `#EXT-X-STREAM-INF`) → `/api/hls/playlist?u=...&sid=...`; everything else → `/api/hls/segment?u=...&sid=...`.
  - Relative URIs are resolved against the final upstream playlist URL (`new URL(raw, baseUrl)`).
- Response: `200`, `Content-Type: application/vnd.apple.mpegurl; charset=utf-8`, `Cache-Control: no-store`.

### `GET /api/hls/segment?u={encoded}&sid={sid}`

- Same URL validation as playlist.
- Forwards the browser's `Range` header, adds WebView headers and the `Cookie` header from the jar for `sid` (if any). Timeout 90 s.
- Passes through status `200`/`206`, `Content-Type` (default `video/mp2t`), `Content-Length`, `Content-Range`, `Accept-Ranges` (default `bytes`), `Cache-Control: no-store`. Body is streamed (`upstream.body`), not buffered.
- Upstream non-200/206 → `502`. Network failure → `502`.

### `GET /api/abyss/stream?u={encoded}` | `?c={base64url}`

Two modes, described byte-for-byte in `decoding.md` §6:

- `u`: direct MP4 URL. Must be `https`, no port/credentials, host ending `.sssrr.org` / `.abysscdn.com` (`403` otherwise). `Range` is forwarded; the first 64 KiB of the file is decrypted while streaming; bytes beyond 64 KiB pass through unchanged. Upstream status and headers (`Content-Type`, `Content-Length`, `Content-Range`, `Accept-Ranges`) are preserved.
- `c`: base64url JSON `{ md5, res, size, host }`. Validated: `md5`/`res` positive integers, `size` integer > 65536, `host` allowed. The stream is served by fetching one signed 2 MiB part at a time (`/sora/...`) with `Range` restricted to the requested slice. `Content-Length` and `Content-Range` are computed locally; status `206` when the client sent a `Range`, else `200`.
- Invalid spec → `400`; network/upstream failure → `502`.

### `GET /api/img?u={encoded}`

- Hosts allowed: `image.tmdb.org`, `airkelapaasli.site`, `www.airkelapaasli.site`, `rebahinxxi3.website`, `rebahinxxi3.casa` (plus the current resolved base host). Others → `403`.
- Upstream-host URLs are rewritten to the active origin before fetching.
- Cache: 24 h TTL, 160 entries (insertion-ordered eviction), in-flight dedupe, max 3 concurrent fetches.
- Upstream response must have `Content-Type: image/*`; otherwise `404`.
- Response: `200`, `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`.

### `GET /api/search?q={query}`

- Query trimmed, capped at 80 characters. Empty → `{ query: "", items: [] }`.
- Calls `getSearchData(query)` page 1 and returns the first 8 items.
- Upstream errors return `{ query, items: [] }` with status 200.

## 11. Observed HLS layout (JuicyCodes)

Example: `club-kid-2026`, server 1.

- URL shape: `https://datura.groovy.monster/stream/variant/<token>`.
- Playlist: `#EXTM3U`, `#EXT-X-VERSION`, target duration, `#EXT-X-BYTERANGE` before each segment URL, `#EXT-X-ENDLIST`. No `#EXT-X-MAP`, `#EXT-X-KEY`, `#EXT-X-DISCONTINUITY`, or `#EXT-X-STREAM-INF` — it is a direct media playlist.
- 729 segments, cumulative byte ranges covering 1,222,057,904 bytes, total duration 7298.56 s. Segment sizes range from ~37 KB to ~6.66 MB (4 segments exceed 4.5 MB). Every URI is unique (different token) but the ranges are contiguous, so the proxy forwards `Range: bytes=<offset>-<end>`.
- Segment durations vary (about 5.4–16 s); average ~1.68 MB, bitrate roughly 0.6–2.5 Mbps.
- The proxy does not alter segment bytes: a `206` fetch through `/api/hls/segment` with a `Range` header is byte-identical to the same request made directly to the CDN with the WebView headers.
- Config `sources.labels` lists two quality names (`720` → `720P HD`, `480` → `480P HQ`) but `sources.file` contains only one variant URL; there is no separate URL for 480p in the config.

## 12. Catalog measurements

Numbers below come from scripts run against the live upstream during development.

### Movie catalog

- `/movies` pages 1–18 contain 887 unique slugs; pages after ~18 repeat.
- Stream resolution over 887 slugs: **853** resolved (`200`), **34** failed (`502`).
- Breakdown of the 34 failures:
  - 12 recovered when retried individually — transient upstream `520`.
  - 21 have no server at all upstream (`data-iframe=""`); 16 of those expose a YouTube `trailerId` on the detail page.
  - 1 (`dune-part-three-2026`) returns a Cloudflare `403` challenge for non-browser requests.
- SPS probe sample over 100 movies: 31 HLS streams carry an SPS, 62 HLS streams have no SPS, 5 resolved to `mode: "file"` (Abyss), 2 returned `502`.
- Quality badges seen across the catalog: `720p` / `720P` dominant, `CAM` / `HD CAM` for new releases, `HD` occasionally. No `1080p` badge exists in the catalog; the JuicyCodes config only defines `720` and `480` labels.

### Series

- `/tv-shows` yields 455 slugs across 24 pages (`/series/page/{n}/`).
- First 40 slugs resolved: 38 `200`, 2 transient `520`.

## 13. Failure modes observed upstream and how BANGUNIN handles them

| Observation | Cause | Handling |
| --- | --- | --- |
| `520`/`522` from the WordPress origin | Origin overloaded when hit with many parallel requests | Concurrency capped at 4, retries with backoff, stale cache fallback, `allSettled` for home tabs |
| `403` on player host `199.87.210.226` / `178.211.139.171` | Missing `X-Requested-With: com.example.rebahin` or missing WebView UA | Headers reproduced exactly (§8) |
| `403` on player host from Vercel `iad1` (US) | Player host rejects datacenter/US egress or requires region affinity | Vercel project pins functions to `sin1` via `vercel.json` |
| HLS playlist/segments fail `403` | CDN requires the WebView headers plus an `Origin`/`Referer` of the player host | All playlist/segment requests use `streamRequestHeaders` |
| HLS plays audio only, `totalVideoFrames = 0` | Upstream H.264 encode lacks SPS/PPS and uses length-prefixed slices | SPS probe skips the server; next candidate (often Abyss) is used; client watchdog catches any remaining silent-picture case (`decoding.md` §4) |
| Image `404` on detail/watch | Upstream emits truncated TMDB URL (`.../t/p/w780`) | `imgProxy` rejects truncated size-only paths |
| Empty `data-iframe` | Title has no video source upstream, trailer only | Play page reports no server; detail page offers Trailer |
| `Video is not ready` in player config | Upstream player is still preparing the episode | Specific error message shown to the user |

## 14. Limits and invariants

- BANGUNIN stores no user data. My List lives in `localStorage` (`bangunin:mylist:v1`), volume preference in `bangunin:volume` (≤100% restored on reload; boost above 100% is opt-in per session).
- No upstream token is persisted: `playerUrl`, `streamUrl`, and `sid` exist only in process memory (caches above) or in the current page request.
- Every proxy endpoint validates the destination host against an allowlist before issuing a server-side request; arbitrary URLs cannot be fetched through the app.
- `REBAHIN_BASE_URL` exists for local development against a specific mirror; production uses the resolver with the fallback above.
