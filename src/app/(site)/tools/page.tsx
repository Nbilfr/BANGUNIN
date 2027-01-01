import Link from "next/link";
import { TOOLS_PAGES } from "@/lib/rebahin/taxonomies";
import { ArrowLeftIcon } from "@/components/ui/Icons";

export const metadata = { title: "Tools" };

export default function ToolsPage() {
  return (
    <div className="page">
      <div className="page-head">
        <h1 className="page-title">Tools</h1>
        <p className="page-subtitle">
          Panduan praktis untuk mengunduh dan menonton dengan lancar.
        </p>
      </div>

      <div className="tools-grid">
        {TOOLS_PAGES.map((tool) => (
          <Link key={tool.slug} href={`/tools/${tool.slug}`} className="tool-card">
            <h2>{tool.name}</h2>
            <p>Buka panduan langkah demi langkah.</p>
            <span className="tool-cta">Baca panduan</span>
          </Link>
        ))}
      </div>

      <div className="page-body">
        <Link href="/" className="nf-btn nf-btn-ghost">
          <ArrowLeftIcon />
          Ke Beranda
        </Link>
      </div>
    </div>
  );
}
