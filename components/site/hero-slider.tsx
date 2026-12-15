"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type Slide = { url: string; width: number | null; height: number | null; caption: string | null };

/**
 * The hero's photos inside the arch. Cross-fades every 6 seconds, pauses while the pointer or the
 * keyboard focus is on it (and under reduced motion), swipes on phones, and has a progress line per
 * photo that doubles as its button.
 */
export function HeroSlider({ slides, labels }: { slides: Slide[]; labels: { previous: string; next: string; show: string; region: string } }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const startX = useRef<number | null>(null);
  const count = slides.length;
  const go = useCallback((i: number) => setIndex(((i % count) + count) % count), [count]);

  useEffect(() => {
    if (count < 2 || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => go(index + 1), 6000);
    return () => window.clearTimeout(timer);
  }, [index, paused, count, go]);

  const rtl = () => document.documentElement.dir === "rtl";
  const current = slides[index];

  return (
    <div
      className="relative size-full"
      role="region"
      aria-roledescription="carousel"
      aria-label={labels.region}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onPointerDown={(e) => (startX.current = e.clientX)}
      onPointerUp={(e) => {
        if (startX.current === null) return;
        const dx = e.clientX - startX.current;
        startX.current = null;
        if (Math.abs(dx) < 40) return;
        // Swiping towards the reading end shows the next photo.
        go(index + ((dx < 0) !== rtl() ? 1 : -1));
      }}
      data-testid="clinic-gallery"
    >
      {slides.map((slide, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- already a resized WebP from our storage
        <img
          key={slide.url}
          src={slide.url}
          alt={slide.caption ?? ""}
          width={slide.width ?? undefined}
          height={slide.height ?? undefined}
          fetchPriority={i === 0 ? "high" : undefined}
          loading={i === 0 ? "eager" : "lazy"}
          draggable={false}
          aria-hidden={i !== index}
          className={cn("absolute inset-0 size-full object-cover transition-opacity duration-1000 ease-out", i === index ? "opacity-100" : "opacity-0")}
        />
      ))}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/45 to-transparent" />
      {current?.caption ? (
        <p className="absolute inset-x-6 bottom-12 text-center text-sm text-white drop-shadow" aria-live="polite">
          {current.caption}
        </p>
      ) : null}
      {count > 1 ? (
        <div className="absolute inset-x-0 bottom-4 flex items-center justify-center gap-2">
          <button type="button" onClick={() => go(index - 1)} aria-label={labels.previous} className="flex size-9 items-center justify-center rounded-full bg-black/25 text-white backdrop-blur hover:bg-black/40">
            <ChevronRight aria-hidden className="size-4 ltr:hidden" />
            <ChevronLeft aria-hidden className="size-4 rtl:hidden" />
          </button>
          <div className="flex gap-1.5">
            {slides.map((slide, i) => (
              <button key={slide.url} type="button" onClick={() => go(i)} aria-label={labels.show.replace("#", String(i + 1))} aria-current={i === index || undefined} className="flex h-9 items-center">
                <span className="block h-1 w-7 overflow-hidden rounded-full bg-white/40">
                  <span
                    className={cn("block h-full origin-left bg-white rtl:origin-right", i === index ? "slide-progress" : i < index ? "scale-x-100" : "scale-x-0")}
                    style={i === index && !paused ? undefined : { animationPlayState: "paused" }}
                  />
                </span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => go(index + 1)} aria-label={labels.next} className="flex size-9 items-center justify-center rounded-full bg-black/25 text-white backdrop-blur hover:bg-black/40">
            <ChevronLeft aria-hidden className="size-4 ltr:hidden" />
            <ChevronRight aria-hidden className="size-4 rtl:hidden" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
