"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  AvatarIcon,
  ChevronDownIcon,
  CloseIcon,
  MenuIcon,
  SearchIcon,
} from "@/components/ui/Icons";
import { COUNTRIES, GENRES, SERIES_CATEGORIES, YEARS } from "@/lib/rebahin/taxonomies";
import type { MediaCard } from "@/lib/rebahin/types";
import { SITE } from "@/lib/site";

const MAIN_LINKS = [
  { href: "/", label: "Beranda" },
  { href: "/tv-shows", label: "Series" },
  { href: "/movies", label: "Film" },
  { href: "/new-popular", label: "Baru & Populer" },
  { href: "/my-list", label: "Daftar Saya" },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<MediaCard[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [menuOpen]);

  useEffect(() => {
    const onDocumentClick = (event: MouseEvent) => {
      document.querySelectorAll<HTMLDetailsElement>(".nf-drop[open]").forEach((details) => {
        if (!details.contains(event.target as Node)) details.open = false;
      });
    };
    document.addEventListener("click", onDocumentClick);
    return () => document.removeEventListener("click", onDocumentClick);
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, [searchOpen]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const controller = new AbortController();
    const id = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { items?: MediaCard[] };
        setSuggestions(Array.isArray(data.items) ? data.items : []);
      } catch {
        /* ignore aborted or offline */
      }
    }, 320);
    return () => {
      window.clearTimeout(id);
      controller.abort();
    };
  }, [query]);

  const changeQuery = (value: string) => {
    setQuery(value);
    if (value.trim().length < 2) setSuggestions([]);
  };

  const runSearch = () => {
    const q = query.trim();
    if (!q) return;
    setSuggestions([]);
    setSearchOpen(false);
    setMenuOpen(false);
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    runSearch();
  };

  return (
    <>
      <header className={`nf-nav${scrolled ? " is-scrolled" : ""}`}>
        <Link href="/" className="nf-wordmark" aria-label={`${SITE.name} Beranda`}>
          {SITE.name}
        </Link>

        <nav className="nf-links" aria-label="Navigasi utama">
          {MAIN_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`nf-link${isActive(pathname, link.href) ? " is-active" : ""}`}
            >
              {link.label}
            </Link>
          ))}

          <details className="nf-drop">
            <summary className="nf-link">
              Jelajahi
              <ChevronDownIcon />
            </summary>
            <div
              className="nf-drop-menu nf-browse-menu"
              onClick={(event) => {
                const details = event.currentTarget.closest("details");
                if (details) details.open = false;
              }}
            >
              <div className="nf-menu-col">
                <h3>Genre Film</h3>
                {GENRES.map((genre) => (
                  <Link key={genre.slug} href={`/genre/${genre.slug}`}>
                    {genre.name}
                  </Link>
                ))}
              </div>
              <div className="nf-menu-col">
                <h3>Serial TV</h3>
                <Link href="/tv-shows">Semua Serial</Link>
                {SERIES_CATEGORIES.map((cat) => (
                  <Link key={cat.slug} href={`/genre/${cat.slug}`}>
                    {cat.name}
                  </Link>
                ))}
              </div>
              <div className="nf-menu-col">
                <h3>Negara</h3>
                {COUNTRIES.map((country) => (
                  <Link key={country.slug} href={`/country/${country.slug}`}>
                    {country.name}
                  </Link>
                ))}
              </div>
              <div className="nf-menu-col">
                <h3>Tahun</h3>
                {YEARS.slice(0, 12).map((year) => (
                  <Link key={year} href={`/year/${year}`}>
                    {year}
                  </Link>
                ))}
              </div>
            </div>
          </details>
        </nav>

        <div className="nf-nav-right">
          <form
            className={`nf-search${searchOpen ? " is-open" : ""}`}
            role="search"
            onSubmit={submitSearch}
          >
            {searchOpen && (
              <input
                ref={inputRef}
                className="nf-search-input"
                type="search"
                value={query}
                onChange={(event) => changeQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    setSearchOpen(false);
                    setSuggestions([]);
                  }
                }}
                placeholder="Cari film, series..."
                aria-label="Cari judul"
              />
            )}
            <button
              type="button"
              className="icon-btn"
              aria-label={searchOpen ? "Tutup pencarian" : "Buka pencarian"}
              onClick={() => {
                if (searchOpen && query.trim()) {
                  runSearch();
                } else if (searchOpen) {
                  setSearchOpen(false);
                } else {
                  setSearchOpen(true);
                }
              }}
            >
              {searchOpen ? <CloseIcon /> : <SearchIcon />}
            </button>
          </form>

          <details className="nf-drop">
            <summary className="nf-link" aria-label="Menu profil">
              <span className="nf-avatar">
                <AvatarIcon />
              </span>
            </summary>
            <div
              className="nf-drop-menu is-single nf-profile-menu"
              onClick={(event) => {
                const details = event.currentTarget.closest("details");
                if (details) details.open = false;
              }}
            >
              <Link href="/my-list">Daftar Saya</Link>
              <Link href="/tools">Tools</Link>
              <Link href="/dmca">DMCA</Link>
              <Link href="/privacy">Privasi</Link>
            </div>
          </details>

          <button
            type="button"
            className="icon-btn nf-burger"
            aria-label="Buka menu"
            onClick={() => setMenuOpen(true)}
          >
            <MenuIcon />
          </button>
        </div>

        {searchOpen && suggestions.length > 0 && (
          <div className="nf-search-suggest" role="listbox" aria-label="Saran pencarian">
            {suggestions.map((item) => (
              <Link
                key={item.id}
                href={`/title/${item.type}/${item.slug}`}
                className="nf-suggest-item"
                onClick={() => {
                  setSearchOpen(false);
                  setSuggestions([]);
                  setQuery("");
                }}
              >
                {item.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.image} alt="" />
                ) : (
                  <span />
                )}
                <span>{item.title}</span>
              </Link>
            ))}
          </div>
        )}
      </header>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            className="nf-mobile-drawer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setMenuOpen(false)}
          >
            <motion.aside
              className="nf-mobile-panel"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "tween", ease: [0.32, 0.94, 0.6, 1], duration: 0.28 }}
              onClick={(event) => event.stopPropagation()}
              aria-label="Menu navigasi"
            >
              <div className="nf-mobile-head">
                <Link href="/" className="nf-wordmark" onClick={() => setMenuOpen(false)}>
                  {SITE.name}
                </Link>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Tutup menu"
                  onClick={() => setMenuOpen(false)}
                >
                  <CloseIcon />
                </button>
              </div>

              <form className="search-bar" onSubmit={submitSearch} style={{ margin: 0 }}>
                <SearchIcon />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => changeQuery(event.target.value)}
                  placeholder="Cari film, series..."
                  aria-label="Cari judul"
                />
              </form>

              <nav aria-label="Navigasi mobile">
                {[
                  ...MAIN_LINKS,
                  { href: "/tools", label: "Tools" },
                  { href: "/dmca", label: "DMCA" },
                ].map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="nf-mobile-link"
                    onClick={() => setMenuOpen(false)}
                  >
                    {link.label}
                  </Link>
                ))}
              </nav>

              <div>
                <p className="nf-mobile-group-title">Genre</p>
                <div className="nf-mobile-chips">
                  {GENRES.map((genre) => (
                    <Link
                      key={genre.slug}
                      href={`/genre/${genre.slug}`}
                      onClick={() => setMenuOpen(false)}
                    >
                      {genre.name}
                    </Link>
                  ))}
                </div>
              </div>
              <div>
                <p className="nf-mobile-group-title">Negara</p>
                <div className="nf-mobile-chips">
                  {COUNTRIES.map((country) => (
                    <Link
                      key={country.slug}
                      href={`/country/${country.slug}`}
                      onClick={() => setMenuOpen(false)}
                    >
                      {country.name}
                    </Link>
                  ))}
                </div>
              </div>
              <div>
                <p className="nf-mobile-group-title">Tahun</p>
                <div className="nf-mobile-chips">
                  {YEARS.map((year) => (
                    <Link key={year} href={`/year/${year}`} onClick={() => setMenuOpen(false)}>
                      {year}
                    </Link>
                  ))}
                </div>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
