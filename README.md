<p align="center">
  <img src="public/bangunin-logo.png" alt="BANGUNIN" width="380">
</p>

<p align="center">
  BANGUNIN is a complete movie catalog and streaming website.<br>
  A Netflix-style streaming UI for the Rebahin catalog — no login, press play.
</p>

<p align="center">
  <a href="https://bangunin-movie.vercel.app/"><b>Live demo: bangunin-movie.vercel.app</b></a>
</p>

---

BANGUNIN was built by sniffing the Rebahin Android app and re-verifying the flows against the Rebahin website. Taken from the APK/traffic: active-domain resolver (`testapk.xyz/get_link_alamat.php`), Android WebView headers (`User-Agent`, `X-Requested-With: com.example.rebahin`), play pages (`data-iframe` base64), the JuicyCodes player (obfuscated `_juicycodes` → config JSON), HLS on `datura.groovy.monster` with `EXT-X-BYTERANGE` segments, and the Abyss fallback (`player.abyssplayer.com`) with its AES-256-CTR `datas` payload. Page structure, card/detail selectors, search, and static pages come from the public site HTML and are normalized to the active domain.

No accounts, no user database. Catalog, images, and streams all come from Rebahin.

## Features

- Home: billboard hero, rails for Baru Upload, Sedang Populer (`/genre/populer/`), Featured, Film Terbaru, genres/countries, and TV series. Rails auto-advance every 7 seconds and pause on hover/focus/drag or `prefers-reduced-motion`.
- Movies (`/movies`) and TV Series (`/tv-shows`) with pagination.
- Category pages for genre (including slash slugs like `drama/series-malaysia`), country, year, and quality.
- Search (`/search?q=`) with `/page/N/?s=` pagination and an 8-item live suggest endpoint at `/api/search`.
- Movie/series detail: rating, synopsis, metadata, genres, countries, cast, directors, YouTube trailer, Play button, My List, and a related-titles rail.
- Player: server picker with quality badges (Server 1/2/3 · 720P), series episodes, HLS via `hls.js` through an internal proxy, Abyss MP4 through an internal proxy, keyboard controls, fullscreen, error recovery, and a frame watchdog.
- My List stored in `localStorage` (`bangunin:mylist:v1`, auto-migrated from `netflixindo:mylist:v1`) and synced across tabs.
- DMCA, Tools, and Privacy pages sourced from the upstream site.
- Responsive at 390/768/1440 px.

## Running

```bash
npm install
npm run dev
# open http://localhost:3000
```

Production:

```bash
npm run build
npm start
```

Other scripts: `npm run typecheck` (`tsc --noEmit`), `npm run lint` (`eslint .`).

Optional environment variable:

- `REBAHIN_BASE_URL` — forces the source domain and skips the `testapk.xyz` resolver. Default fallback: `https://airkelapaasli.site`.

## Project layout

```text
src/
  app/
    (site)/                     public pages + navbar/footer
    watch/[type]/[slug]/        player page
    api/img/                    image proxy (allowlist + cache + dedupe)
    api/stream/[type]/[slug]/   stream config resolver (JSON)
    api/hls/playlist/           m3u8 proxy + segment rewriting
    api/hls/segment/            segment proxy (Range, cookie jar)
    api/abyss/stream/           Abyss MP4 proxy (64 KiB head decrypt / /sora/ parts)
    api/search/                 live suggest
  components/                   Navbar, BillboardHero, Rail, PosterCard, GridCard,
                                WatchClient, PlayerControls, MyList, Pagination, etc.
  lib/rebahin/
    client.ts                   domain resolver, HTML fetch + retry/priority, URL normalization
    cache.ts                    in-memory TTL cache + stale fallback
    parse/                      card, home, detail, episode, static page parsers
    decode.ts                   JuicyCodes payload decoder
    abyss.ts                    Abyss decoder (AES-256-CTR, renditions, /sora/ parts)
    hlsProbe.ts                 H.264 SPS probe for broken HLS segments
    stream.ts                   server/player resolver → HLS or file
    cookies.ts                  per-sid playlist cookie jar
    queries/                    home, list, category, search, detail, static queries
    taxonomies.ts               genre/country/year/quality/tools lists
```

## How it works

1. Detail pages fetch upstream movie/series pages through the internal parser.
2. The Play button opens `/watch/[type]/[slug]`. The server fetches the play page, decodes `data-iframe`, then decodes the player: JuicyCodes → m3u8, or Abyss → MP4.
3. Before HLS playback starts, the first segment is checked for an H.264 SPS. Broken encodes from the source (no SPS/PPS, audio only) are skipped and the resolver moves to the next server (Abyss).
4. Playlists and segments are proxied through `/api/hls/playlist` and `/api/hls/segment` with Android WebView headers. The playlist is rewritten so every segment and URI goes through our origin.
5. `WatchClient` plays HLS with `hls.js` or native MP4 for Abyss, with the server picker, controls, and a `totalVideoFrames` watchdog.

Upstream endpoints, selectors, headers, decode algorithms, HLS format, and internal APIs:

- [docs/api-rebahin.md](docs/api-rebahin.md)
- [docs/decoding.md](docs/decoding.md)

## Auto-run

Windows (Task Scheduler, at logon):

```powershell
schtasks /Create /TN "BANGUNIN" /SC ONLOGON /TR "cmd /c cd /d C:\path\to\BANGUNIN && npm run build && npm start" /RL HIGHEST
```

Linux (systemd, e.g. `/etc/systemd/system/bangunin.service`):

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

Vercel: import the GitHub repo `Nbilfr/BANGUNIN`, framework Next.js, no required environment variables. Streaming routes use the Node.js runtime.
