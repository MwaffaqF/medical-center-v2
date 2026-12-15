"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Fades and lifts `[data-reveal]` elements in as they scroll into view. Works in every browser
 * (CSS scroll timelines do not run on iPhone Safari). Without JavaScript, or with reduced motion,
 * everything simply shows (see globals.css).
 */
export function RevealObserver() {
  const pathname = usePathname();
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.shown = "";
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    const watch = () => document.querySelectorAll<HTMLElement>("[data-reveal]:not([data-shown])").forEach((el) => observer.observe(el));
    watch();
    // New content (a client page change, a list that grows) is picked up too.
    const mutations = new MutationObserver(watch);
    mutations.observe(document.body, { childList: true, subtree: true });
    document.documentElement.dataset.reveal = "on";
    return () => {
      mutations.disconnect();
      observer.disconnect();
    };
  }, [pathname]);
  return null;
}
