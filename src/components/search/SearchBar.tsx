"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SearchIcon } from "@/components/ui/Icons";

const SUGGESTED = ["Action", "Horror", "Drama", "Godzilla", "Drakor", "2026"];

export default function SearchBar({ initialQuery }: { initialQuery: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);

  return (
    <>
      <form
        className="search-bar"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          const q = value.trim();
          if (q) router.push(`/search?q=${encodeURIComponent(q)}`);
        }}
      >
        <SearchIcon />
        <input
          type="search"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Cari judul film atau series"
          aria-label="Cari judul"
          autoFocus
        />
      </form>
      {!initialQuery && (
        <div className="search-related">
          <span>Populer:</span>
          {SUGGESTED.map((term) => (
            <button
              key={term}
              type="button"
              className="filter-chip"
              onClick={() => {
                setValue(term);
                router.push(`/search?q=${encodeURIComponent(term)}`);
              }}
            >
              {term}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
