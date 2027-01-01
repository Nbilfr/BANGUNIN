import Link from "next/link";

interface PaginationProps {
  page: number;
  totalPages: number;
  hasNext: boolean;
  hrefFor: (page: number) => string;
}

function pageWindow(page: number, total: number): (number | "gap")[] {
  const pages = new Set<number>([1, total, page, page - 1, page + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const output: (number | "gap")[] = [];
  for (const p of sorted) {
    const last = output[output.length - 1];
    if (typeof last === "number" && p - last > 1) output.push("gap");
    output.push(p);
  }
  return output;
}

export default function Pagination({ page, totalPages, hasNext, hrefFor }: PaginationProps) {
  if (totalPages <= 1) return null;
  const steps = pageWindow(page, totalPages);

  return (
    <nav className="pagination" aria-label="Halaman katalog">
      <Link
        href={hrefFor(Math.max(1, page - 1))}
        className={`page-pill${page <= 1 ? " is-disabled" : ""}`}
        aria-disabled={page <= 1}
        aria-label="Halaman sebelumnya"
      >
        Sebelumnya
      </Link>

      {steps.map((step, index) =>
        step === "gap" ? (
          <span key={`gap-${index}`} className="page-pill is-disabled" aria-hidden="true">
            …
          </span>
        ) : (
          <Link
            key={step}
            href={hrefFor(step)}
            className={`page-pill${step === page ? " is-current" : ""}`}
            aria-current={step === page ? "page" : undefined}
          >
            {step}
          </Link>
        ),
      )}

      <Link
        href={hrefFor(Math.min(totalPages, page + 1))}
        className={`page-pill${!hasNext ? " is-disabled" : ""}`}
        aria-disabled={!hasNext}
        aria-label="Halaman berikutnya"
      >
        Berikutnya
      </Link>
    </nav>
  );
}
