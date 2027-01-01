"use client";

import { useState } from "react";
import Link from "next/link";
import type { MediaCard } from "@/lib/rebahin/types";
import MyListButton from "@/components/mylist/MyListButton";
import { PlayIcon } from "@/components/ui/Icons";

interface PosterCardProps {
  card: MediaCard;
  rank?: number;
}

export default function PosterCard({ card, rank }: PosterCardProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const titleHref = `/title/${card.type}/${card.slug}`;
  return (
    <article className="rail-card">
      <Link
        href={titleHref}
        className="card-hit"
        aria-label={`${card.title}${rank ? `, peringkat ${rank}` : ""}`}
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
          {card.type === "series" && !card.episodes && <span>Series</span>}
        </div>
        <div className="card-overlay-actions">
          <Link
            href={`/watch/${card.type}/${card.slug}`}
            className="icon-btn is-play"
            aria-label={`Putar ${card.title}`}
          >
            <PlayIcon />
          </Link>
          <MyListButton item={card} variant="icon" />
        </div>
      </div>
    </article>
  );
}
