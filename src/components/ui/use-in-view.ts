"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Returns a ref + whether the element has entered the viewport (once).
 * Used to trigger reveal/stagger animations only when scrolled into view.
 * Defaults to `true` when IntersectionObserver is unavailable (SSR/old browsers).
 */
export function useInView<T extends HTMLElement = HTMLDivElement>(
  options?: IntersectionObserverInit,
) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      }
    }, options ?? { threshold: 0.2 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [options]);

  return { ref, inView };
}
