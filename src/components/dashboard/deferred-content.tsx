"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Reserve the feature's space, then mount once it approaches the viewport. */
export function DeferredContent({ children, fallback, className }: { children: ReactNode; fallback: ReactNode; className?: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (visible || !container.current) return;
    if (typeof IntersectionObserver === "undefined") {
      const timer = window.setTimeout(() => setVisible(true), 0);
      return () => window.clearTimeout(timer);
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "200px" });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [visible]);

  return <div ref={container} className={className}>{visible ? children : fallback}</div>;
}
