import { notFound } from "next/navigation";
import { QUALITIES } from "@/lib/rebahin/taxonomies";
import CategoryListing from "@/components/pages/CategoryListing";

export const revalidate = 600;

interface PageProps {
  params: Promise<{ quality: string }>;
  searchParams: Promise<{ page?: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { quality } = await params;
  const found = QUALITIES.find((q) => q.slug === quality);
  return { title: found ? `Kualitas ${found.name}` : "Kualitas" };
}

export default async function QualityPage({ params, searchParams }: PageProps) {
  const { quality } = await params;
  const found = QUALITIES.find((q) => q.slug === quality);
  if (!found) notFound();
  const query = await searchParams;
  const page = Math.max(1, Math.min(50, Number.parseInt(query.page ?? "1", 10) || 1));

  return (
    <CategoryListing
      kind="quality"
      slug={quality}
      page={page}
      baseHref={`/quality/${quality}`}
    />
  );
}
