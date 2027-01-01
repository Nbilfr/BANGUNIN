import { notFound } from "next/navigation";
import { findGenre } from "@/lib/rebahin/taxonomies";
import CategoryListing from "@/components/pages/CategoryListing";

export const revalidate = 600;

interface PageProps {
  params: Promise<{ slug: string[] }>;
  searchParams: Promise<{ page?: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  const joined = slug.join("/");
  const genre = findGenre(joined);
  return { title: genre ? `Genre ${genre.name}` : "Genre" };
}

export default async function GenrePage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const joined = slug.join("/");
  const genre = findGenre(joined);
  if (!genre) notFound();

  const query = await searchParams;
  const page = Math.max(1, Math.min(50, Number.parseInt(query.page ?? "1", 10) || 1));

  return (
    <CategoryListing
      kind="genre"
      slug={joined}
      page={page}
      baseHref={`/genre/${joined}`}
    />
  );
}
