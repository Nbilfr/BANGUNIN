"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { HeroSlide } from "@/lib/rebahin/types";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  InfoIcon,
  PlayIcon,
} from "@/components/ui/Icons";

const ROTATE_MS = 7000;
const SWIPE_THRESHOLD = 50;

export default function BillboardHero({ slides }: { slides: HeroSlide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const dragStart = useRef<number | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const goTo = useCallback(
    (next: number) => {
      if (slides.length === 0) return;
      setIndex(((next % slides.length) + slides.length) % slides.length);
    },
    [slides.length],
  );

  useEffect(() => {
    if (slides.length <= 1 || paused || reduced) return;
    const id = window.setInterval(() => {
      setIndex((current) => (current + 1) % slides.length);
    }, ROTATE_MS);
    return () => window.clearInterval(id);
  }, [slides.length, paused, reduced]);

  if (!slides.length) return null;
  const slide = slides[index % slides.length];

  return (
    <section
      className="billboard"
      aria-roledescription="carousel"
      aria-label="Film pilihan"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onPointerDown={(event) => {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        dragStart.current = event.clientX;
      }}
      onPointerUp={(event) => {
        const start = dragStart.current;
        dragStart.current = null;
        if (start === null) return;
        const delta = event.clientX - start;
        if (Math.abs(delta) < SWIPE_THRESHOLD) return;
        goTo(delta < 0 ? index + 1 : index - 1);
      }}
      onPointerCancel={() => {
        dragStart.current = null;
      }}
    >
      {slides.map((item, i) => (
        <div
          key={`${item.type}:${item.slug}`}
          className={`billboard-slide${i === index ? " is-active" : ""}`}
          aria-hidden={i !== index}
        >
          <div className="billboard-media">
            {item.backdrop && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.backdrop} alt="" loading={i === 0 ? "eager" : "lazy"} />
            )}
          </div>
        </div>
      ))}

      <div className="billboard-content" key={`${slide.type}:${slide.slug}`}>
        <h1 className="billboard-title">{slide.title}</h1>
        <div className="billboard-meta">
          {slide.genres.map((genre) => (
            <span key={genre}>{genre}</span>
          ))}
          {slide.year && <span>{slide.year}</span>}
          {slide.duration && <span>{slide.duration}</span>}
          {slide.rating && <span>Rating {slide.rating}</span>}
          {slide.quality && <span>{slide.quality}</span>}
        </div>
        {slide.synopsis && <p className="billboard-synopsis">{slide.synopsis}</p>}
        <div className="billboard-actions">
          <Link href={`/watch/${slide.type}/${slide.slug}`} className="nf-btn nf-btn-play">
            <PlayIcon />
            Putar
          </Link>
          <Link href={`/title/${slide.type}/${slide.slug}`} className="nf-btn nf-btn-info">
            <InfoIcon />
            Info Selengkapnya
          </Link>
        </div>
      </div>

      {slide.rating && (
        <div className="billboard-badge">
          <span>Rating {slide.rating}</span>
          {slide.quality && <span>· {slide.quality}</span>}
        </div>
      )}

      {slides.length > 1 && (
        <>
          <button
            type="button"
            className="billboard-nav is-prev"
            onClick={() => goTo(index - 1)}
            aria-label="Slide sebelumnya"
          >
            <ChevronLeftIcon />
          </button>
          <button
            type="button"
            className="billboard-nav is-next"
            onClick={() => goTo(index + 1)}
            aria-label="Slide berikutnya"
          >
            <ChevronRightIcon />
          </button>
        </>
      )}
    </section>
  );
}
