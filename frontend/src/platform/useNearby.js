import { useEffect, useRef, useState } from "react";

// Native lazy loading can fetch several screens ahead. Defer decorative
// assets until the section is close, retaining the reserved space.
export function useNearby(immediate = false) {
  const ref = useRef(null);
  const [near, setNear] = useState(() => immediate || typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (near || immediate || !ref.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        setNear(true);
      }
    }, { rootMargin: "360px 0px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [near, immediate]);
  return [ref, near || immediate];
}
