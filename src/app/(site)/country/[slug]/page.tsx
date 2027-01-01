import { notFound } from "next/navigation";
import { findCountry } from "@/lib/rebahin/taxonomies";
import CategoryListing from "@/components/pages/CategoryListing";

export const revalidate = 600;

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  const country = findCountry(slug);
  return { title: country ? `Film & Series ${country.name}` : "Negara" };
}

export default async function CountryPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  if (!findCountry(slug)) notFound();
  const query = await searchParams;
  const page = Math.max(1, Math.min(50, Number.parseInt(query.page ?? "1", 10) || 1));

  return <CategoryListing kind="country" slug={slug} page={page} baseHref={`/country/${slug}`} />;
}
