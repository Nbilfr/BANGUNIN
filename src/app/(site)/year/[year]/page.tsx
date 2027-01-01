import { notFound } from "next/navigation";
import { YEARS } from "@/lib/rebahin/taxonomies";
import CategoryListing from "@/components/pages/CategoryListing";

export const revalidate = 600;

interface PageProps {
  params: Promise<{ year: string }>;
  searchParams: Promise<{ page?: string }>;
}

export function generateStaticParams() {
  return YEARS.map((year) => ({ year }));
}

export async function generateMetadata({ params }: PageProps) {
  const { year } = await params;
  return { title: `Rilis ${year}` };
}

export default async function YearPage({ params, searchParams }: PageProps) {
  const { year } = await params;
  if (!/^\d{4}$/.test(year)) notFound();
  const query = await searchParams;
  const page = Math.max(1, Math.min(50, Number.parseInt(query.page ?? "1", 10) || 1));

  return <CategoryListing kind="year" slug={year} page={page} baseHref={`/year/${year}`} />;
}
