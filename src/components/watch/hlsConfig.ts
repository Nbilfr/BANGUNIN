import type { HlsConfig } from "hls.js";

/**
 * Buffer generously and never cap quality to the player size, so a slow
 * connection keeps playing at full resolution instead of dropping detail.
 */
export const WATCH_HLS_CONFIG: Partial<HlsConfig> = {
  enableWorker: false,
  lowLatencyMode: false,
  startLevel: -1,
  capLevelToPlayerSize: false,
  backBufferLength: 90,
  maxBufferLength: 60,
  maxMaxBufferLength: 600,
  maxBufferSize: 120 * 1000 * 1000,
  abrEwmaDefaultEstimate: 5_000_000,
  manifestLoadingMaxRetry: 5,
  manifestLoadingRetryDelay: 800,
  levelLoadingMaxRetry: 5,
  levelLoadingRetryDelay: 800,
  fragLoadingMaxRetry: 8,
  fragLoadingRetryDelay: 800,
};
