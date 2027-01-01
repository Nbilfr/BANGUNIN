import Link from "next/link";
import { COUNTRIES, GENRES, YEARS } from "@/lib/rebahin/taxonomies";
import { SITE } from "@/lib/site";

export default function Footer() {
  return (
    <footer className="nf-footer">
      <div className="nf-footer-inner">
        <ul className="nf-footer-links">
          <li>
            <Link href="/">Beranda</Link>
          </li>
          <li>
            <Link href="/movies">Film</Link>
          </li>
          <li>
            <Link href="/tv-shows">Serial TV</Link>
          </li>
          <li>
            <Link href="/new-popular">Baru &amp; Populer</Link>
          </li>
          <li>
            <Link href="/my-list">Daftar Saya</Link>
          </li>
          <li>
            <Link href="/dmca">DMCA</Link>
          </li>
          <li>
            <Link href="/tools">Tools</Link>
          </li>
          <li>
            <Link href="/privacy">Privasi</Link>
          </li>
          {GENRES.slice(0, 4).map((genre) => (
            <li key={genre.slug}>
              <Link href={`/genre/${genre.slug}`}>Genre {genre.name}</Link>
            </li>
          ))}
          {COUNTRIES.slice(0, 3).map((country) => (
            <li key={country.slug}>
              <Link href={`/country/${country.slug}`}>Film {country.name}</Link>
            </li>
          ))}
          {YEARS.slice(0, 3).map((year) => (
            <li key={year}>
              <Link href={`/year/${year}`}>Rilis {year}</Link>
            </li>
          ))}
        </ul>
        <p className="nf-footer-note">
          {SITE.name} adalah antarmuka katalog tanpa login. Sumber data dan stream: Rebahin.{" "}
          {SITE.name} bukan afiliasi Netflix, Inc.
        </p>
      </div>
    </footer>
  );
}
