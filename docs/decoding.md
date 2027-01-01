# Decoding notes: JuicyCodes payload, HLS segments, H.264 parameter sets, Abyss

This document records the payload formats decoded by BANGUNIN, the byte-level evidence for each format, and the failure modes found while decoding them. Hosts and tokens in examples are redacted to placeholders; live tokens are short-lived.

## 1. Data flow from play page to stream

```text
GET /{slug}/play/  (movie)          GET /series/{slug}/watch/  (series)
  └─ server element: <a ... data-iframe="<base64>">...<small>720P</small></a>
       └─ base64 → https://<player-host>/player/<code>   or   /embed/<code>
            ├─ JuicyCodes player (199.87.210.226, 178.211.139.171, 95.214.52.215)
            │    └─ HTML contains _juicycodes("..." + "..." + ...)
            │         └─ decodeJuicyPayload → "var config = {...}"
            │              └─ JSON: sources.file → https://datura.groovy.monster/stream/variant/<token>
            │                   └─ HLS media playlist (EXT-X-BYTERANGE)
            └─ Abyss player (player.abyssplayer.com, short.icu, short.ink)
                 └─ HTML contains datas = "<base64 JSON>"
                      └─ JSON { slug, md5_id, user_id, media }
                           └─ media decrypted with AES-256-CTR → list of MP4 renditions
```

`parsePlayServers()` collects every `[data-iframe]`. `parseEpisodes()` reads `a.btn-eps[data-iframe]` for series and re-extracts `player|embed` URLs from the decoded string with a pattern tolerant of malformed prefixes (`https:/https://...`); hosts on `199.87.210.226` sort first.

## 2. JuicyCodes payload (`src/lib/rebahin/decode.ts`)

### 2.1 Extracting the encoded argument

The player page contains a call of the form `_juicycodes("part1" + "part2" + ...)`. `extractEncodedPayload(html)`:

1. Finds `_juicycodes(`.
2. Scans forward tracking string state (with `\` escapes), quote character, and parenthesis depth until the matching `)`.
3. Collects every single- or double-quoted literal in the argument list. Each literal is unescaped with `JSON.parse("\"...\"")`; on failure, `\uXXXX` sequences are decoded with a regex.
4. Concatenates all literals into one `encoded` string.

### 2.2 Decoding algorithm

`decodeJuicyPayload(encoded)`:

1. `encoded` must be at least 8 characters.
2. `salt`: take the last 3 characters, map each to `charCodeAt(c) - 100`, concatenate the digits, parse as an integer. Example: `"4>?"` → `"456"` → `456`.
3. `body = encoded.slice(0, -3)`. The body is base64url: replace `_` with `+`, `-` with `/`, append `=` padding to a multiple of 4, then base64-decode to a latin1 string `raw`.
4. Every character of `raw` must be one of the ten symbols below. The symbol's index (`0..9`) is appended to a digit string.

   | Index | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
   | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
   | Symbol | `` ` `` | `%` | `-` | `+` | `*` | `$` | `!` | `_` | `^` | `=` |

5. The digit string is split into groups of 4 digits. Each group yields one output character: `String.fromCharCode((parseInt(group, 10) % 1000) - salt)`. A trailing group shorter than 4 digits is ignored (`match(/.{4}/g)`).

The output is JavaScript source text beginning with `var config = {...};`.

### 2.3 Extracting the JSON

`extractJsonObject()` locates `var config =` (or the first `=`), finds the first `{` after it, and scans to the matching `}` while respecting string state and escapes. The slice is parsed with `JSON.parse` into `JuicyConfig`:

```json
{
  "width": "100%",
  "image": "https://<host>/images/<token>/thumbnail.jpg",
  "aspectratio": "16:9",
  "pipIcon": "disabled",
  "tracks": [
    { "kind": "captions", "label": "<title>", "default": true, "file": "https://<host>/subtitle/<token>" },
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

Fields consumed by BANGUNIN:

| Field | Use |
| --- | --- |
| `sources.file` | HLS playlist URL; must be `https` and on an allowed stream host |
| `sources.labels` | Quality label map; forwarded as `labels` in `/api/stream` (the config has no separate URL per label) |
| `image` | Fallback poster |
| `tracks[]` | Only entries whose `file` starts with `https://` are forwarded to the player |

Allowed stream hosts (`allowedStreamHost`): any hostname ending in `.groovy.monster` or `.havanabrown.im`. The players rotate CDN subdomains (`datura`, `daisy`, `malabo`, `radian`, `hyperion`, …), so matching is by suffix.

### 2.4 Observed result

For `club-kid-2026` server 1, the decoded `sources.file` points to a playlist on `datura.groovy.monster`. The playlist has 729 `#EXT-X-BYTERANGE` entries, `#EXT-X-ENDLIST`, and total coverage of 1,222,057,904 bytes (see `api-rebahin.md` §11). Each segment URI carries its own token, but the range offsets are contiguous, and the CDN serves the requested byte range with `Range: bytes=<offset>-<end>` (status `206`).

## 3. H.264 elementary stream inside the TS segments

This section documents the defect that caused "video stuck on first frame with audio playing" for a large share of recent titles, and the probe that detects it before playback.

### 3.1 Symptoms

For affected titles (100-movie sample: 62 of 93 HLS streams):

- `hls.js` attaches, `video.currentTime` advances, `readyState` reaches 4, `video.error` is `null`.
- `video.getVideoPlaybackQuality().totalVideoFrames` stays `0`, `videoWidth` stays `0`.
- `ffmpeg -i seg.ts` reports `non-existing PPS 0 referenced`, `crop values invalid`, and `frames decoded = 0`.
- Opening the original embed page (`199.87.210.226/player/<id>`) in headless Chrome produces the same result: audio plays, no video frame is decoded. The defect is in the upstream encode, not in BANGUNIN's proxy (byte equality between proxy and upstream was verified, §3.3).

### 3.2 Container and bitstream structure

The segments are MPEG-TS (188-byte packets) with PMT stream types `0x1b` (H.264, PID 256) and `0x0f` (AAC, PID 257). Extracting the video PES payload gives an elementary stream with the following layout:

- Each access unit begins with an AUD in Annex-B form: `00 00 00 01 09 f0`.
- After the AUD, NAL units are stored with a **4-byte big-endian length prefix** (AVCC framing, as in an MP4 sample), not with Annex-B start codes. First frames of `seg_direct0.ts`:

  ```text
  00000001 09f0                              AUD (Annex-B start code)
  00000001 0600                              length=1, NAL type 6 (SEI), 1 byte payload
  000000d0 658884003f6ffe...                 length=208, NAL type 5 (IDR slice)
  00000001 09f0                              AUD
  00000025 419a...                           length=37, NAL type 1 (non-IDR slice)
  00000001 09f0                              AUD
  00000022 419e...                           length=34, NAL type 1 (non-IDR slice)
  ```

- Across the first segment, parsed under the "AUD + 4-byte length prefix" model: 266 access units, NAL types `{1: 272, 5: 2, 6: 1}`. No NAL type 7 (SPS) or 8 (PPS) exists anywhere in the segment; searches for `00 00 01 67`, `00 00 00 01 67`, `00 00 01 68`, `00 00 00 01 68` across `seg_direct0.ts`, `seg_1.ts`, and `seg_2.ts` return 0 matches. A byte sweep at 0/100 MB/400 MB/800 MB/1.2 GB of the complete 1.2 GB stream also contains no SPS/PPS.
- Segment boundaries cut the MPEG-TS stream mid-PES/mid-NAL because the `EXT-X-BYTERANGE` offsets are arbitrary byte positions. Example: `seg_1.ts` begins with `00 00 d5 bd 65 88 84 00 ...` — `0x0000d5bd` (54,717) is the AVCC length prefix of the slice that started at the end of segment 0, not a fresh AUD.
- Apparent SPS matches (`00 00 01 67`) inside slice payloads fail validation: the following `profile_idc` byte is not a legal H.264 profile value (e.g. 103, 1, 0x9e). These are emulation-prevention-adjacent accidentals in slice data, not parameter sets.

Consequences for the browser pipeline: `hls.js` transmuxes TS to fMP4 and needs SPS/PPS to build the `avcC` description and to find a keyframe boundary. Without them, the MSE SourceBuffer accepts audio (AAC) but produces no decodable video samples, which matches the observed `totalVideoFrames = 0`.

Additional framerate/bitrate observations from the playlist: segment durations vary between roughly 5.4 s and 16 s, sizes between 37 KB and 6.66 MB, average ~1.68 MB, bitrate roughly 0.6–2.5 Mbps.

### 3.3 Byte integrity check

`/api/hls/segment?u=<cdn>&sid=<sid>` with `Range: bytes=0-3088839` returns `206`, `Content-Range: bytes 0-3088839/1222057904`, and its body is byte-identical to a direct request to the CDN made with the Android WebView headers (`X-Requested-With: com.example.rebahin` etc.). The proxy forwards the bytes unchanged.

### 3.4 SPS probe (`src/lib/rebahin/hlsProbe.ts`)

`probeHlsPlayable(streamUrl, headers)` runs once per player page (cached 10 min under `hlsprobe:<playerUrl>`):

1. `loadMediaPlaylist` fetches the URL and, if the response is a master playlist (`#EXT-X-STREAM-INF`), follows the first variant, recursively up to depth 2.
2. If the media playlist has `#EXT-X-MAP:URI="..."`, the init segment is fetched and checked for an `avcC` or `hvcC` box (ASCII search in the first bytes).
3. Otherwise, the first segment is located from its `#EXT-X-BYTERANGE:<len>@<offset>` tag (or offset 0 with default window). A request is sent for `Range: bytes=<offset>-<offset+min(len, 65536)-1>` using `streamRequestHeaders()`.
4. `hasAnnexBSps(buf)` scans for `00 00 01` or `00 00 00 01` followed by byte `0x67` and verifies that the next byte (`profile_idc`) is one of the valid H.264 profiles: `44, 66, 77, 83, 86, 88, 100, 110, 118, 122, 128, 134, 135, 138, 139, 244`.
5. Return values:
   - `true` — SPS found; stream should decode.
   - `false` — bytes fetched successfully but no SPS; the encode is broken.
   - `null` — network error, non-2xx response, or timeout (12 s); not treated as proof of breakage.

`resolveStream()` skips candidates whose probe returns `false` and moves to the next server. `null` and `true` both keep the candidate. If every candidate returns `false`, the resolver throws `Server video judul ini sedang rusak di sumbernya (gambar tidak bisa diputar). Coba lagi beberapa saat lagi.`.

Client-side watchdog in `WatchClient.tsx`: once playback starts and `video.currentTime >= 2`, a 1 s interval checks `video.videoWidth` and `totalVideoFrames`. A positive picture stops the watchdog. If `videoWidth === 0` and frames are 0 (or unavailable), playback is stopped and the user is offered another server. This covers failures that slip past the probe (e.g. probe network errors).

### 3.5 Probe sample results (100 movies)

| Probe outcome | Count |
| --- | --- |
| HLS with valid SPS (`true`) | 31 |
| HLS without SPS (`false`) | 62 |
| Resolved to `mode: "file"` (Abyss) | 5 |
| `502` during resolution | 2 |

Titles with a broken HLS server and an Abyss server resolve to the Abyss server (`mode: "file"`). Titles whose only servers are broken HLS return the `502` error described above.

## 4. Abyss payload (`src/lib/rebahin/abyss.ts`)

### 4.1 `datas` payload

The Abyss embed page (`https://player.abyssplayer.com/<slug>`; short links `short.icu/<slug>` and `short.ink/<slug>` are rewritten to that form) contains:

```text
datas = "<base64>"
```

`parseAbyssDatas(html)` extracts the base64 string with `/datas\s*=\s*"([A-Za-z0-9+/=]+)"/`, decodes it as latin1, and parses JSON:

```json
{ "slug": "...", "md5_id": 1234567890, "user_id": 12345, "media": "<latin1 ciphertext>" }
```

Missing `slug` or `media` → `Data player Abyss tidak lengkap`.

### 4.2 Key derivation and media decryption

- `seed = "<user_id>:<slug>:<md5_id>"`
- `key = ASCII(MD5(seed).hex)` → 32 bytes, used directly as the AES-256 key.
- `iv = key[0..16]` (first 16 bytes), interpreted as a 128-bit big-endian counter.
- Cipher: AES-256-CTR. For a plaintext/ciphertext byte offset `off`: counter block = `iv + floor(off / 16)`; discard `off % 16` keystream bytes before XOR (CTR is seekable).
- Decrypting `media` at offset 0 yields UTF-8 JSON of the form:

```json
{
  "mp4": {
    "sources": [
      { "label": "720p", "res_id": 720, "size": 123456789, "codec": "avc1", "url": "https://<host>", "path": "/<path>.mp4" },
      { "res_id": 720, "size": 123456789, "sub": "a", "codec": "avc1" }
    ],
    "domains": ["<host-a>", "<host-b>"]
  }
}
```

Rendition selection (`pickAbyssStream`):

1. Single-file candidates: `url` and `path` present, joined as `url + "/" + path`, and allowed by `isAllowedAbyssMediaUrl` (§4.6). Sorted by `res_id` descending; on equal `res_id`, non-AV1 codec first. The first becomes `kind: "single"`.
2. If no single-file candidate exists, chunked candidates: `res_id` present, `size > 65536`, and a host available from `domains`. Sort is the same. The first becomes `kind: "chunk"`.
3. Host for a chunked rendition: first domain containing `source.sub` (if non-empty); otherwise `domains[size % domains.length]`.
4. No rendition at all → `Rendisi video Abyss tidak ditemukan`.

### 4.3 Single-file rendition

The MP4 hosted on the Abyss CDN has only its **first 64 KiB encrypted** (`ABYSS_HEAD_BYTES = 65536`); the rest is plain MP4.

- Key seed: `filename = basename(url.pathname)`. `key = ASCII(MD5(filename).hex)`; `iv = key[0..16]`.
- Proxy `/api/abyss/stream?u=<url>`:
  - Forwards the client's `Range`.
  - Reads the upstream `Content-Range` (or the request `Range`) to determine the absolute start offset.
  - If the start offset is `< 65536`, a streaming transform decrypts bytes at their absolute offsets using `abyssHeadDecryptor`: counter = `iv + floor(offset / 16)`, skip `offset % 16` bytes. Bytes at or beyond 65536 pass through untouched.
  - Preserves upstream status and headers (`Content-Type`, `Content-Length`, `Content-Range`, `Accept-Ranges`).

### 4.4 Chunked rendition (`/sora/` parts)

Chunked files are served in parts of `ABYSS_PART_SIZE = 2 MiB` (`size <= 2 MiB` handled as one part when `size > 64 KiB`). Each part is fetched from a signed URL:

- `partSize = min(size, 2 MiB)`
- `path = /mp4/{md5}/{res}/{size}/{partSize}/{index}`
- `digits = byte array of the decimal digits of size` (`'1','2','3'` → bytes `1,2,3`)
- `key = ASCII(MD5(digits).hex)`, `iv = key[0..16]`
- `ciphertext = AES-256-CTR(key, iv).encrypt(path)`
- `inner = base64(ciphertext)` with `=` padding removed
- `token = base64(inner)` (tokenizing the base64 text again) with `=` padding removed
- URL: `https://{host}/sora/{size}/{token}`

The proxy `/api/abyss/stream?c=<base64url JSON {md5, res, size, host}>`:

- Validates `md5`/`res` as positive integers, `size` as an integer `> 65536`, and `host` with `isAllowedAbyssHost`.
- Computes `start`/`end` from the client's `Range` (clamped to `0..size-1`) and emits `Content-Length = end - start + 1`, `Content-Range: bytes start-end/size` (only when a `Range` header was sent), `Accept-Ranges: bytes`, `Cache-Control: no-store`, status `206` with a range or `200` without.
- Streams via a `ReadableStream`: for each part index covering the requested window, requests `Range: bytes=<from>-<to>` from the signed `/sora/` URL (where `from`/`to` are relative to the part), enqueues the slice, and advances to the next part. Non-2xx from the part URL throws (the response ends with an error).
- If the CDN returns `200` (ignoring `Range`), the slice is cut locally from `from..to`.

### 4.5 Allowlists

- `isAllowedAbyssHost` / `isAllowedAbyssMediaUrl`: `https:` only; no username, password, or port; hostname matches `^[a-z0-9-]+(\.[a-z0-9-]+)+$`; hostname ends with `.sssrr.org` or `.abysscdn.com`.
- Player hosts (`isAbyssHost`): hostname ends with `abyssplayer.com`, `abysscdn.com`, or `playembedapi.site`, contains `abyss`, or is exactly `short.icu` / `short.ink`.
- `parseChunkSpec` applies the same host check to the `host` embedded in `c`.

### 4.6 Short-link normalization

`abyssEmbedUrl(url)`: if the host is `short.icu` or `short.ink`, take the last non-empty path segment as `slug` and return `https://player.abyssplayer.com/<slug>`. Any other URL is returned unchanged.

## 5. Player-side handling of the decoded stream

The browser never contacts the upstream player or CDN directly:

- HLS: `WatchClient` creates an `hls.js` instance with `WATCH_HLS_CONFIG` (`enableWorker: false`, `lowLatencyMode: false`, `startLevel: -1`, `capLevelToPlayerSize: false`, `backBufferLength: 90`, `maxBufferLength: 60`, `maxMaxBufferLength: 600`, `maxBufferSize: 120 MB`, `abrEwmaDefaultEstimate: 5 Mbps`, manifest/level retries 5, fragment retries 8 with 800 ms delay). The playlist URL is `/api/hls/playlist?u=<encoded upstream>`; the rewriter routes every segment back through `/api/hls/segment` on this origin. `MEDIA_ERROR` triggers `recoverMediaError()` once before the error state is shown.
- Abyss: `mode: "file"` sets the element `src` to `/api/abyss/stream?...` and uses native progressive playback with `loadedmetadata` as the ready signal.
- Mode selection in the watch page: `mode === "file" ? stream.streamUrl : "/api/hls/playlist?u=" + encodeURIComponent(stream.streamUrl)`.

## 6. Volume booster (not upstream decoding, documented for completeness)

`<video>.volume` is capped at `1.0`. Above 100% the watch player routes the video element through a Web Audio graph once:

```text
MediaElementAudioSourceNode → GainNode (0..2) → DynamicsCompressorNode → WaveShaper (clip ±1) → destination
```

- Limiter settings: `threshold 0 dB`, `knee 0`, `ratio 20:1`, `attack 0.003 s`, `release 0.25 s`. With `threshold 0` Chromium's automatic makeup gain is `pow(1 / saturate(1), 0.6) = 1`, so signals below full scale pass uncoloured.
- The WaveShaper uses the two-point curve `[-1, 1]`, clamping whatever passes the limiter's 3 ms attack to ±1.0.
- Gain changes use `setTargetAtTime(value, now, 0.02)` to avoid clicks.
- The graph is created only when the user moves the slider above 100% (a media element can only be connected once, and connection moves volume control into the graph: the element stays at `volume = 1`, `muted = false`; mute is gain `0`).
- iPhone/iPad Safari are excluded (`volumeBoostSupported()` returns false): element volume is read-only on iOS and routing media through Web Audio interferes with AirPlay/background audio. Maximum there is 100%.
- OfflineAudioContext checks (Chromium): a 0.2 amplitude sine at 1×/1.5×/2× gain produces peaks 0.2/0.3/0.4 (linear); a 0.8 amplitude sine at 2× peaks at 1.0; a 0.55 amplitude sine at 2× peaks at 1.0.

## 7. Validation summary

| Check | Method | Result |
| --- | --- | --- |
| JuicyCodes decode | `decodeJuicyPayload` against live player pages | Produces valid `var config = {...}`; `JSON.parse` succeeds |
| Playlist rewrite | Proxy fetch of rewritten playlist and first segment | Segment bytes identical to direct CDN fetch with WebView headers |
| SPS probe | 100-movie sample | 31 with SPS, 62 without, 5 file mode, 2 errors |
| HLS playback gate | Headless Chrome: `currentTime` advancing, `totalVideoFrames` increasing, `videoWidth/videoHeight > 0`, no API responses outside 200/206 | Passes on healthy HLS and on Abyss fallback |
| Broken encode reproduction | Official embed page in headless Chrome | Same failure (`totalVideoFrames = 0`) as BANGUNIN before the probe was added |
| Abyss fallback | `club-kid-2026` (`mode: "file"`) | Frames decoded, `videoWidth × videoHeight = 1284×694` |
| Range pass-through | `/api/hls/segment` `Range: bytes=0-3088839` | `206`, `Content-Range: bytes 0-3088839/1222057904`, body unchanged |

## 8. Security and invariants

- Player pages are fetched with `https.request` and `rejectUnauthorized: false` only because `199.87.210.226` serves an incomplete certificate chain; the helper is used for public player HTML, never for credentials or user data.
- Every proxy endpoint (playlist, segment, image, Abyss single, Abyss chunk, chunk `host`) validates its target against an allowlist before fetching. No endpoint accepts an arbitrary URL.
- `_juicycodes` and `datas` payloads are decoded server-side; the browser only receives internal proxy URLs and the parsed stream URL behind a proxy path.
- No secrets or upstream tokens are stored in the repository. `sid` cookie jars live in process memory only (TTL 1 hour); stream/player caches are in-memory with the TTLs listed in `api-rebahin.md` §3.
