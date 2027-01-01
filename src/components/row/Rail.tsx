"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/Icons";
import type { RailData } from "@/lib/rebahin/types";
import PosterCard from "@/components/card/PosterCard";

export default function Rail({ rail }: { rail: RailData }) {
  const [emblaRef, emblaApi] = useEmblaCarousel({
    align: "start",
    containScroll: "trimSnaps",
    dragFree: true,
  });
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const [paused, setPaused] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!emblaApi) return;
    const update = () => {
      setCanPrev(emblaApi.canScrollPrev());
      setCanNext(emblaApi.canScrollNext());
    };
    update();
    emblaApi.on("select", update);
    emblaApi.on("reInit", update);
    emblaApi.on("pointerDown", () => {
      draggingRef.current = true;
      setPaused(true);
    });
    emblaApi.on("pointerUp", () => {
      draggingRef.current = false;
      setPaused(false);
    });
    return () => {
      emblaApi.off("select", update);
      emblaApi.off("reInit", update);
    };
  }, [emblaApi]);

  // Netflix-style auto-advance; pauses on hover/focus/drag and respects
  // prefers-reduced-motion.
  useEffect(() => {
    if (!emblaApi || paused || focusWithin || draggingRef.current) return;
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      if (emblaApi.canScrollNext()) emblaApi.scrollNext();
      else emblaApi.scrollTo(0);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [emblaApi, paused, focusWithin]);

  const scrollPrev = useCallback(() => emblaApi?.scrollPrev(), [emblaApi]);
  const scrollNext = useCallback(() => emblaApi?.scrollNext(), [emblaApi]);

  if (!rail.items.length) return null;
  const headingId = `rail-${rail.id}-title`;

  return (
    <section
      className="rail"
      aria-labelledby={headingId}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={() => setFocusWithin(false)}
    >
      <div className="rail-head">
        <h2 id={headingId} className="rail-title">
          {rail.title}
        </h2>
      </div>

      <button
        type="button"
        className="rail-nav is-prev"
        onClick={scrollPrev}
        disabled={!canPrev}
        aria-label={`Geser ${rail.title} ke kiri`}
      >
        <ChevronLeftIcon />
      </button>

      <div className="rail-viewport" ref={emblaRef}>
        <div className="rail-track">
          {rail.items.map((item, index) => (
            <div
              key={`${item.type}:${item.slug}`}
              className={`rail-slide${rail.ranked ? " is-rank" : ""}`}
            >
              {rail.ranked ? (
                <div className="rail-item">
                  <span className="rank-num" aria-hidden="true">
                    {index + 1}
                  </span>
                  <PosterCard card={item} rank={index + 1} />
                </div>
              ) : (
                <PosterCard card={item} />
              )}
            </div>
          ))}
        </div>
      </div>

      <button
        type="button"
        className="rail-nav is-next"
        onClick={scrollNext}
        disabled={!canNext}
        aria-label={`Geser ${rail.title} ke kanan`}
      >
        <ChevronRightIcon />
      </button>
    </section>
  );
}
