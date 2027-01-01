import {
  ExitFullscreenIcon,
  FullscreenIcon,
  PauseIcon,
  PlayIcon,
  Replay10Icon,
  VolumeIcon,
  VolumeMuteIcon,
} from "@/components/ui/Icons";
import { formatTime } from "./formatTime";

interface PlayerControlsProps {
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  volumeLimit: number;
  muted: boolean;
  fullscreen: boolean;
  onTogglePlay: () => void;
  onSeekBy: (delta: number) => void;
  onSeekTo: (value: number) => void;
  onChangeVolume: (value: number) => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
}

export default function PlayerControls({
  playing,
  currentTime,
  duration,
  volume,
  volumeLimit,
  muted,
  fullscreen,
  onTogglePlay,
  onSeekBy,
  onSeekTo,
  onChangeVolume,
  onToggleMute,
  onToggleFullscreen,
}: PlayerControlsProps) {
  const progress = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="watch-bottom" onClick={(event) => event.stopPropagation()}>
      <input
        className="watch-seek"
        type="range"
        min={0}
        max={duration || 0}
        step={0.1}
        value={Math.min(currentTime, duration || 0)}
        onChange={(event) => onSeekTo(Number(event.target.value))}
        aria-label="Posisi video"
        style={{
          backgroundImage: "linear-gradient(var(--nf-red), var(--nf-red))",
          backgroundSize: `${progress}% 100%`,
        }}
      />

      <div className="watch-controls">
        <button
          type="button"
          className="icon-btn"
          onClick={onTogglePlay}
          aria-label={playing ? "Jeda" : "Putar"}
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => onSeekBy(-10)}
          aria-label="Mundur 10 detik"
        >
          <Replay10Icon />
        </button>
        <span className="watch-time">
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>
        <span className="watch-spacer" />
        <div className="watch-volume">
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleMute}
            aria-label={muted ? "Nyalakan suara" : "Bisukan suara"}
          >
            {muted || volume === 0 ? <VolumeMuteIcon /> : <VolumeIcon />}
          </button>
          <input
            type="range"
            min={0}
            max={volumeLimit}
            step={0.05}
            value={muted ? 0 : Math.min(volume, volumeLimit)}
            onChange={(event) => onChangeVolume(Number(event.target.value))}
            aria-label="Volume"
            title={volumeLimit > 1 ? "Volume hingga 200%" : "Volume"}
          />
          {!muted && volume > 1 && (
            <span className="watch-volume-pct">{Math.round(volume * 100)}%</span>
          )}
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleFullscreen}
          aria-label={fullscreen ? "Keluar layar penuh" : "Layar penuh"}
        >
          {fullscreen ? <ExitFullscreenIcon /> : <FullscreenIcon />}
        </button>
      </div>
    </div>
  );
}
