import { SITE } from "@/lib/site";

export default function NetflixLoader({ label = "Memuat..." }: { label?: string }) {
  return (
    <div className="nf-loader" role="status" aria-live="polite" aria-label={label}>
      <span className="nf-loader-word" aria-hidden="true">
        {SITE.name}
      </span>
      <span className="nf-loader-bar" aria-hidden="true" />
      <span className="nf-loader-label">{label}</span>
    </div>
  );
}
