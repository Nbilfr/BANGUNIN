"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import Hls from "hls.js";
import type { ErrorData } from "hls.js";
import { PlayIcon } from "@/components/ui/Icons";
import PlayerTopBar from "./PlayerTopBar";
import PlayerControls from "./PlayerControls";
import { WATCH_HLS_CONFIG } from "./hlsConfig";
import type { WatchEpisode, WatchServer } from "./PlayerTopBar";
import {
  applyGraphVolume,
  createVolumeGraph,
  maxVolume,
  readStoredVolume,
  storeVolume,
  type VolumeGraph,
} from "./volumeBoost";

interface WatchClientProps {
  title: string;
  backHref: string;
  playlistUrl: string;
  /** "hls" (default) streams a playlist; "file" is a progressive MP4. */
  mode?: "hls" | "file";
  poster?: string;
  episodes?: WatchEpisode[];
  currentEpisode?: number;
  watchBase?: string;
  servers?: WatchServer[];
  serverIndex?: number;
}

type Status = "loading" | "ready" | "error";

const IDLE_MS = 2800;

const noopSubscribe = () => () => {};

type VideoWithWebkit = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
};

export default function WatchClient({
  title,
  backHref,
  playlistUrl,
  mode = "hls",
  poster,
  episodes,
  currentEpisode,
  watchBase,
  servers,
  serverIndex = 0,
}: WatchClientProps) {
  const [showEps, setShowEps] = useState(false);
  const [showServers, setShowServers] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const idleTimer = useRef<number | null>(null);
  const graphRef = useRef<VolumeGraph | null>(null);
  const volumeRef = useRef(1);
  const mutedRef = useRef(false);

  const [status, setStatus] = useState<Status>("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volumeOverride, setVolumeOverride] = useState<number | null>(null);
  const [muted, setMuted] = useState(false);
  const [idle, setIdle] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const volumeLimit = useSyncExternalStore(noopSubscribe, maxVolume, () => 1);
  const storedVolume = useSyncExternalStore(noopSubscribe, readStoredVolume, () => 1);
  const volume = volumeOverride ?? storedVolume;

  useEffect(() => {
    volumeRef.current = volume;
    const video = videoRef.current;
    if (video && !graphRef.current) video.volume = Math.min(1, volume);
  }, [volume]);

  // Attach hls.js (or native HLS on Safari) and report fatal errors.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    setStatus("loading");
    setErrorMsg("");
    setBuffering(true);
    setCurrentTime(0);
    setDuration(0);
    setPlaying(false);

    let hls: Hls | null = null;
    let cancelled = false;
    let frameTimer: number | null = null;

    // Some upstream HLS streams carry audio without a decodable picture
    // (missing SPS/PPS). Catch that shortly after playback starts instead of
    // leaving the user staring at a frozen frame.
    const watchFrames = () => {
      if (frameTimer) return;
      frameTimer = window.setInterval(() => {
        if (cancelled) return;
        if (video.paused || video.currentTime < 2) return;
        const quality =
          typeof video.getVideoPlaybackQuality === "function"
            ? video.getVideoPlaybackQuality()
            : null;
        const frames = quality ? quality.totalVideoFrames : null;
        if (video.videoWidth > 0 && (frames === null || frames > 0)) {
          // Picture confirmed: stop watching.
          if (frameTimer) window.clearInterval(frameTimer);
          frameTimer = null;
          return;
        }
        if (video.videoWidth === 0 && (frames === null || frames === 0)) {
          if (frameTimer) window.clearInterval(frameTimer);
          frameTimer = null;
          hls?.destroy();
          setStatus("error");
          setBuffering(false);
          setPlaying(false);
          setErrorMsg("Server ini hanya mengirim suara tanpa gambar. Coba server lain.");
        }
      }, 1000);
    };

    const onReady = () => {
      if (cancelled) return;
      setStatus("ready");
      watchFrames();
      video.play().catch(() => {
        /* autoplay blocked: user presses the play button */
      });
    };

    const onFatal = (_event: unknown, data: ErrorData) => {
      if (cancelled || !data.fatal) return;
      const detail = data.details;
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        try {
          hls?.recoverMediaError();
          return;
        } catch {
          /* fall through to error state */
        }
      }
      setStatus("error");
      setBuffering(false);
      setErrorMsg(
        detail
          ? `Stream terputus (${detail}). Coba muat ulang atau pilih film lain.`
          : "Stream terputus. Coba muat ulang atau pilih film lain.",
      );
    };

    if (mode === "file") {
      const onFileError = () => {
        if (!cancelled) {
          setStatus("error");
          setBuffering(false);
          setErrorMsg("Berkas video gagal dimuat. Coba server lain.");
        }
      };
      video.addEventListener("error", onFileError);
      video.addEventListener("loadedmetadata", onReady, { once: true });
      video.src = playlistUrl;
      video.load();
      return () => {
        cancelled = true;
        if (frameTimer) window.clearInterval(frameTimer);
        video.removeEventListener("error", onFileError);
        video.removeEventListener("loadedmetadata", onReady);
        video.removeAttribute("src");
        video.load();
      };
    }

    if (Hls.isSupported()) {
      hls = new Hls(WATCH_HLS_CONFIG);
      hls.on(Hls.Events.MANIFEST_PARSED, onReady);
      hls.on(Hls.Events.ERROR, onFatal);
      hls.attachMedia(video);
      hls.on(Hls.Events.MEDIA_ATTACHED, () => {
        if (!cancelled) hls?.loadSource(playlistUrl);
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = playlistUrl;
      video.addEventListener("loadedmetadata", onReady, { once: true });
    } else {
      setStatus("error");
      setBuffering(false);
      setErrorMsg("Browser ini tidak dapat memutar stream HLS.");
    }

    return () => {
      cancelled = true;
      if (frameTimer) window.clearInterval(frameTimer);
      hls?.destroy();
      if (video.src) {
        video.removeAttribute("src");
        video.load();
      }
    };
  }, [playlistUrl, mode, attempt]);

  useEffect(() => {
    const video = videoRef.current;
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    const sync = () =>
      setFullscreen(
        Boolean(
          document.fullscreenElement ||
            doc.webkitFullscreenElement ||
            (video as VideoWithWebkit | null)?.webkitDisplayingFullscreen,
        ),
      );
    const events = ["fullscreenchange", "webkitfullscreenchange"];
    events.forEach((name) => document.addEventListener(name, sync));
    const videoEvents = ["webkitbeginfullscreen", "webkitendfullscreen"];
    videoEvents.forEach((name) => video?.addEventListener(name, sync));
    return () => {
      events.forEach((name) => document.removeEventListener(name, sync));
      videoEvents.forEach((name) => video?.removeEventListener(name, sync));
    };
  }, []);

  const scheduleIdle = useCallback(() => {
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), IDLE_MS);
  }, []);

  const clearIdle = useCallback(() => {
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    setIdle(false);
  }, []);

  useEffect(() => {
    const onActivity = () => {
      if (!playing) return;
      setIdle(false);
      scheduleIdle();
    };
    window.addEventListener("mousemove", onActivity);
    window.addEventListener("touchstart", onActivity, { passive: true });
    window.addEventListener("keydown", onActivity);
    return () => {
      window.removeEventListener("mousemove", onActivity);
      window.removeEventListener("touchstart", onActivity);
      window.removeEventListener("keydown", onActivity);
    };
  }, [playing, scheduleIdle]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {
        setErrorMsg("Browser menolak pemutaran otomatis. Tekan tombol putar sekali lagi.");
      });
    } else {
      video.pause();
    }
  }, []);

  const seekBy = useCallback((delta: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    video.currentTime = Math.min(Math.max(0, video.currentTime + delta), video.duration);
  }, []);

  const seekTo = useCallback((value: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    video.currentTime = Math.min(Math.max(0, value), video.duration);
  }, []);

  const applyVolume = useCallback((value: number, mutedNow: boolean) => {
    const video = videoRef.current;
    if (!video) return;
    const next = Math.min(volumeLimit, Math.max(0, value));
    if (next > 1 && !graphRef.current) {
      graphRef.current = createVolumeGraph(video);
    }
    const graph = graphRef.current;
    if (graph) {
      // Once routed through Web Audio, the element stays at full scale and the
      // graph gain (0 when muted) owns the level.
      video.volume = 1;
      video.muted = false;
      applyGraphVolume(graph, mutedNow ? 0 : next);
      return;
    }
    video.volume = Math.min(1, next);
    video.muted = mutedNow || next === 0;
  }, [volumeLimit]);

  const changeVolume = useCallback((value: number) => {
    const next = Math.min(volumeLimit, Math.max(0, value));
    const nextMuted = next > 0 ? false : mutedRef.current;
    volumeRef.current = next;
    mutedRef.current = nextMuted;
    setVolumeOverride(next);
    setMuted(nextMuted);
    storeVolume(next);
    applyVolume(next, nextMuted);
  }, [applyVolume, volumeLimit]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    applyVolume(volumeRef.current, next);
  }, [applyVolume]);

  const toggleFullscreen = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => void;
    };
    const rootEl = root as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const video = videoRef.current as VideoWithWebkit | null;

    const activeElement = document.fullscreenElement || doc.webkitFullscreenElement;
    if (activeElement) {
      if (typeof document.exitFullscreen === "function") document.exitFullscreen().catch(() => {});
      else doc.webkitExitFullscreen?.();
      return;
    }
    if (video?.webkitDisplayingFullscreen) {
      video.webkitExitFullscreen?.();
      return;
    }

    // Element fullscreen is disabled in some embedded WebViews while native
    // video fullscreen still works; pick the one actually available so the
    // call stays inside the click gesture.
    if (document.fullscreenEnabled !== false) {
      if (typeof root.requestFullscreen === "function") {
        root.requestFullscreen().catch(() => video?.webkitEnterFullscreen?.());
        return;
      }
      if (typeof rootEl.webkitRequestFullscreen === "function") {
        rootEl.webkitRequestFullscreen();
        return;
      }
    }
    // iPhone Safari has no element Fullscreen API; only the video element can
    // enter native fullscreen, and it must be called inside the user gesture.
    video?.webkitEnterFullscreen?.();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (
        (event.key === " " || event.key === "Enter") &&
        (event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement)
      ) {
        return;
      }
      const video = videoRef.current;
      if (!video) return;
      switch (event.key) {
        case " ":
        case "k":
          event.preventDefault();
          togglePlay();
          break;
        case "ArrowRight":
          event.preventDefault();
          seekBy(10);
          break;
        case "ArrowLeft":
          event.preventDefault();
          seekBy(-10);
          break;
        case "ArrowUp":
          event.preventDefault();
          changeVolume(volumeRef.current + 0.05);
          break;
        case "ArrowDown":
          event.preventDefault();
          changeVolume(volumeRef.current - 0.05);
          break;
        case "m":
          toggleMute();
          break;
        case "f":
          toggleFullscreen();
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, seekBy, changeVolume, toggleMute, toggleFullscreen]);

  useEffect(() => {
    return () => {
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
      if (graphRef.current) {
        void graphRef.current.context.close().catch(() => {});
        graphRef.current = null;
      }
    };
  }, []);

  return (
    <div ref={rootRef} className={`watch-root${idle ? " is-idle" : ""}`}>
      <video
        ref={videoRef}
        className="watch-video"
        playsInline
        preload="auto"
        poster={poster}
        onClick={togglePlay}
        onPlay={() => {
          setPlaying(true);
          setBuffering(false);
          clearIdle();
          scheduleIdle();
        }}
        onPause={() => {
          setPlaying(false);
          clearIdle();
        }}
        onPlaying={() => {
          setBuffering(false);
          setPlaying(true);
          scheduleIdle();
        }}
        onWaiting={() => setBuffering(true)}
        onCanPlay={() => setBuffering(false)}
        onTimeUpdate={(event) => {
          setCurrentTime(event.currentTarget.currentTime);
        }}
        onDurationChange={(event) => {
          if (Number.isFinite(event.currentTarget.duration)) {
            setDuration(event.currentTarget.duration);
          }
        }}
        onVolumeChange={(event) => {
          // While boosted, the element stays at volume 1 and the graph owns
          // the level; reading the element back would reset the slider state.
          if (graphRef.current) return;
          const nextVolume = event.currentTarget.volume;
          const nextMuted = event.currentTarget.muted;
          volumeRef.current = nextVolume;
          mutedRef.current = nextMuted;
          setVolumeOverride(nextVolume);
          setMuted(nextMuted);
        }}
      />

      {status === "loading" && (
        <div className="watch-status" role="status">
          <div className="spinner" aria-hidden="true" />
          <h2>Menyiapkan film…</h2>
          <p>Menghubungkan ke server streaming.</p>
        </div>
      )}

      {status === "error" && (
        <div className="watch-status" role="alert">
          <h2>Tidak bisa memutar video</h2>
          <p>{errorMsg || "Terjadi kesalahan saat memuat stream."}</p>
          <div className="detail-actions">
            <button
              type="button"
              className="nf-btn nf-btn-play"
              onClick={() => {
                setAttempt((n) => n + 1);
              }}
            >
              Coba Lagi
            </button>
            {servers && servers.length > 1 && watchBase && (
              <Link
                href={(() => {
                  const next = servers[(servers.findIndex((srv) => srv.index === serverIndex) + 1) % servers.length];
                  const query = new URLSearchParams();
                  if (currentEpisode) query.set("ep", String(currentEpisode));
                  if (next.index > 0) query.set("server", String(next.index));
                  const qs = query.toString();
                  return qs ? `${watchBase}?${qs}` : watchBase;
                })()}
                className="nf-btn nf-btn-ghost"
              >
                Coba Server Lain
              </Link>
            )}
            <Link href={backHref} className="nf-btn nf-btn-info">
              Kembali ke Detail
            </Link>
          </div>
        </div>
      )}

      {status === "ready" && buffering && (
        <div className="watch-status" role="status" style={{ background: "rgba(0,0,0,.35)" }}>
          <div className="spinner" aria-hidden="true" />
        </div>
      )}

      {status === "ready" && !playing && !buffering && (
        <div className="watch-center">
          <button type="button" aria-label="Putar" onClick={togglePlay}>
            <PlayIcon />
          </button>
        </div>
      )}

      <div className="watch-overlay">
        <PlayerTopBar
          title={title}
          backHref={backHref}
          watchBase={watchBase}
          episodes={episodes}
          currentEpisode={currentEpisode}
          servers={servers}
          serverIndex={serverIndex}
          showEps={showEps}
          showServers={showServers}
          onToggleEps={() => {
            setShowEps((open) => !open);
            setShowServers(false);
          }}
          onToggleServers={() => {
            setShowServers((open) => !open);
            setShowEps(false);
          }}
        />

        <PlayerControls
          playing={playing}
          currentTime={currentTime}
          duration={duration}
          volume={volume}
          volumeLimit={volumeLimit}
          muted={muted}
          fullscreen={fullscreen}
          onTogglePlay={togglePlay}
          onSeekBy={seekBy}
          onSeekTo={seekTo}
          onChangeVolume={changeVolume}
          onToggleMute={toggleMute}
          onToggleFullscreen={toggleFullscreen}
        />
      </div>
    </div>
  );
}
