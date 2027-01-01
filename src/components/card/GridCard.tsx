"use client";

import { useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import type { MediaCard } from "@/lib/rebahin/types";
import MyListButton from "@/components/mylist/MyListButton";

interface GridCardProps {
  card: MediaCard;
  portrait?: boolean;
  showMyList?: boolean;
}

export default function GridCard({ card, portrait = false, showMyList = false }: GridCardProps) {
  const [imageFailed, setImageFailed] = useState(false);
  return (
    <article className={clsx("grid-card", portrait && "is-portrait")}>
      <Link
        href={`/title/${card.type}/${card.slug}`}
        className="card-hit"
        aria-label={card.title}
      />
      {card.image && !imageFailed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={card.image} alt="" loading="lazy" onError={() => setImageFailed(true)} />
      ) : (
        <div className="card-image-fallback">{card.title.slice(0, 2)}</div>
      )}
      {card.quality && <span className="card-quality">{card.quality}</span>}
      {card.type === "series" && card.episodes && <span className="card-eps">{card.episodes}</span>}
      <div className="card-overlay">
        <h3 className="card-overlay-title">{card.title}</h3>
        <div className="card-overlay-meta">
          {card.rating && <span className="rating">★ {card.rating}</span>}
          {card.duration && <span>{card.duration} mnt</span>}
        </div>
        {showMyList && (
          <div className="card-overlay-actions">
            <MyListButton item={card} variant="icon" />
          </div>
        )}
      </div>
    </article>
  );
}
