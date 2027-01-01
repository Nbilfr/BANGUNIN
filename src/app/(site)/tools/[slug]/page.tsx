import Link from "next/link";
import { notFound } from "next/navigation";
import { getStaticContent } from "@/lib/rebahin/queries";
import { TOOLS_PAGES } from "@/lib/rebahin/taxonomies";
import { ArrowLeftIcon } from "@/components/ui/Icons";

export const revalidate = 1800;

interface PageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return TOOLS_PAGES.map((tool) => ({ slug: tool.slug }));
}

export async function generateMetadata({ params }: PageProps) {
  const { slug } = await params;
  const tool = TOOLS_PAGES.find((t) => t.slug === slug);
  return { title: tool ? tool.name : "Tools" };
}

export default async function ToolDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const tool = TOOLS_PAGES.find((t) => t.slug === slug);
  if (!tool) notFound();

  let page: { title: string; html: string } | null = null;
  try {
    page = await getStaticContent(tool.path);
  } catch {
    page = null;
  }

  return (
    <div className="legal-page">
      <Link href="/tools" className="nf-btn nf-btn-ghost nf-btn-sm" style={{ marginBottom: 18 }}>
        <ArrowLeftIcon />
        Semua Tools
      </Link>
      <h1>{page?.title || tool.name}</h1>
      {page ? (
        <div
          className="legal-content"
          // Sanitized upstream HTML (scripts, event handlers and forms stripped in parseStaticPage)
          dangerouslySetInnerHTML={{ __html: page.html }}
        />
      ) : (
        <div className="empty-state" style={{ padding: "36px 0 0" }}>
          <h2>Panduan belum bisa dimuat</h2>
          <p>Konten panduan sedang tidak tersedia. Coba beberapa saat lagi.</p>
        </div>
      )}
    </div>
  );
}
