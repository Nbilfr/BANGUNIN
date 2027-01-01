import { getStaticContent } from "@/lib/rebahin/queries";

export const revalidate = 1800;

export const metadata = { title: "DMCA" };

export default async function DmcaPage() {
  let page: { title: string; html: string } | null = null;
  try {
    page = await getStaticContent("/dmca/");
  } catch {
    page = null;
  }

  return (
    <div className="legal-page">
      <h1>{page?.title || "DMCA"}</h1>
      <p className="page-subtitle">
        Ketentuan hak cipta dan permintaan penghapusan konten. Isi halaman ini mengikuti
        halaman DMCA dari sumber katalog (Rebahin).
      </p>
      {page ? (
        <div
          className="legal-content"
          // Sanitized upstream HTML (scripts, event handlers and forms stripped in parseStaticPage)
          dangerouslySetInnerHTML={{ __html: page.html }}
        />
      ) : (
        <div className="empty-state" style={{ padding: "36px 0 0" }}>
          <h2>Halaman DMCA belum bisa dimuat</h2>
          <p>Konten DMCA diambil dari halaman sumber dan sedang tidak tersedia. Coba beberapa saat lagi.</p>
        </div>
      )}
    </div>
  );
}
