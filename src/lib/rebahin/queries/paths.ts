import type { MediaType } from "../types";

export function detailPath(type: MediaType, slug: string): string {
  return type === "series" ? `/series/${slug}/` : `/${slug}/`;
}

export function listPathWithPage(basePath: string, page: number): string {
  if (page <= 1) return basePath;
  return `${basePath.replace(/\/+$/, "")}/page/${page}/`;
}
