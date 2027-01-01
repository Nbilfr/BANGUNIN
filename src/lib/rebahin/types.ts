export type MediaType = "movie" | "series";

export interface MediaCard {
  id: string;
  type: MediaType;
  slug: string;
  /** Upstream path, e.g. /nonton-xxx/ or /series/nonton-xxx/ */
  href: string;
  title: string;
  quality?: string;
  rating?: string;
  duration?: string;
  image?: string;
  episodes?: string;
}

export interface RailData {
  id: string;
  title: string;
  items: MediaCard[];
  ranked?: boolean;
}

export interface HomeTab {
  id: string;
  label: string;
}

export interface HeroSlide {
  type: MediaType;
  slug: string;
  title: string;
  synopsis?: string;
  backdrop?: string;
  genres: string[];
  year?: string;
  duration?: string;
  rating?: string;
  quality?: string;
}

export interface HomeData {
  hero: HeroSlide[];
  rails: RailData[];
}

export interface PaginatedCards {
  items: MediaCard[];
  page: number;
  totalPages: number;
  hasNext: boolean;
}

export interface TitleRef {
  name: string;
  slug: string;
}

export interface EpisodeRef {
  number: number;
  label: string;
  /** Candidate player/embed URLs for this episode; preferred source first. */
  urls: string[];
}

export interface TitleDetail {
  id: string;
  type: MediaType;
  slug: string;
  href: string;
  title: string;
  rating?: string;
  synopsis?: string;
  poster?: string;
  backdrop?: string;
  trailerId?: string;
  genres: TitleRef[];
  countries: TitleRef[];
  actors: string[];
  directors: string[];
  duration?: string;
  quality?: string;
  releaseDate?: string;
  playPath?: string;
  related: MediaCard[];
}

export interface SearchData {
  query: string;
  items: MediaCard[];
  page: number;
  totalPages: number;
  hasNext: boolean;
}

export interface StaticPage {
  title: string;
  html: string;
}

export interface StreamTrack {
  kind?: string;
  file: string;
  label?: string;
  srclang?: string;
  default?: boolean;
}

export interface StreamServer {
  index: number;
  label: string;
  host: string;
}

export interface StreamConfig {
  playerUrl: string;
  streamUrl: string;
  /** "file": progressive MP4 served from our own proxy; "hls" (default). */
  mode?: "hls" | "file";
  image?: string;
  tracks: StreamTrack[];
  labels?: Record<string, string>;
  servers?: StreamServer[];
  serverIndex?: number;
}
