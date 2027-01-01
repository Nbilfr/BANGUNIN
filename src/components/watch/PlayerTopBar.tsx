import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon } from "@/components/ui/Icons";

export interface WatchEpisode {
  number: number;
  label: string;
}

export interface WatchServer {
  index: number;
  label: string;
  host: string;
}

interface PlayerTopBarProps {
  title: string;
  backHref: string;
  watchBase?: string;
  episodes?: WatchEpisode[];
  currentEpisode?: number;
  servers?: WatchServer[];
  serverIndex: number;
  showEps: boolean;
  showServers: boolean;
  onToggleEps: () => void;
  onToggleServers: () => void;
}

export default function PlayerTopBar({
  title,
  backHref,
  watchBase,
  episodes,
  currentEpisode,
  servers,
  serverIndex,
  showEps,
  showServers,
  onToggleEps,
  onToggleServers,
}: PlayerTopBarProps) {
  const router = useRouter();

  const navigate = (event: React.MouseEvent, href: string) => {
    event.preventDefault();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    router.push(href);
  };

  return (
    <div className="watch-top">
      <Link
        href={backHref}
        className="icon-btn"
        aria-label="Kembali"
        onClick={(event) => {
          event.preventDefault();
          if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
          window.location.assign(backHref);
        }}
      >
        <ArrowLeftIcon />
      </Link>
      <p className="watch-title">{title}</p>

      {servers && servers.length > 1 && watchBase && (
        <div className="watch-eps is-server" onClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            className="watch-eps-toggle"
            aria-expanded={showServers}
            onClick={onToggleServers}
          >
            {servers.find((srv) => srv.index === serverIndex)?.label ?? "Server"}
          </button>
          {showServers && (
            <ul className="watch-eps-list">
              {servers.map((srv) => {
                const active = srv.index === serverIndex;
                const query = new URLSearchParams();
                if (currentEpisode) query.set("ep", String(currentEpisode));
                if (srv.index > 0) query.set("server", String(srv.index));
                const qs = query.toString();
                const href = qs ? `${watchBase}?${qs}` : watchBase;
                return (
                  <li key={srv.index}>
                    <Link
                      href={href}
                      className={`watch-eps-item${active ? " is-active" : ""}`}
                      aria-current={active ? "true" : undefined}
                      onClick={(event) => navigate(event, href)}
                    >
                      <span>{srv.label}</span>
                      <span className="watch-eps-cta">
                        {active ? "Sedang dipakai" : "Ganti"}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {episodes && episodes.length > 0 && watchBase && (
        <div className="watch-eps" onClick={(event) => event.stopPropagation()}>
          <button
            type="button"
            className="watch-eps-toggle"
            aria-expanded={showEps}
            onClick={onToggleEps}
          >
            Episode {currentEpisode ?? 1} dari {episodes.length}
          </button>
          {showEps && (
            <ul className="watch-eps-list">
              {episodes.map((entry) => {
                const active = entry.number === currentEpisode;
                const href = `${watchBase}?ep=${entry.number}`;
                return (
                  <li key={entry.number}>
                    <Link
                      href={href}
                      className={`watch-eps-item${active ? " is-active" : ""}`}
                      aria-current={active ? "true" : undefined}
                      onClick={(event) => navigate(event, href)}
                    >
                      <span>{entry.label}</span>
                      <span className="watch-eps-cta">{active ? "Sedang diputar" : "Putar"}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
