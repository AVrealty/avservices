import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { LoadingProgress } from "./LoadingProgress";

// BrowserRouter may keep the old location committed during a suspended transition.
// Observe navigation intent so the progress line appears while that page stays visible.
export function RouteLoadingProgress() {
  const location = useLocation();
  const [pending, setPending] = useState({ location, destination: "" });
  if (pending.location !== location) setPending({ location, destination: "" });
  useEffect(() => {
    function click(event: MouseEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self"))
        return;
      const url = new URL(link.href, window.location.href);
      if (url.origin === window.location.origin)
        setPending({ location, destination: url.pathname + url.search });
    }
    function backOrForward() {
      setPending({ location, destination: window.location.pathname + window.location.search });
    }
    document.addEventListener("click", click, true);
    window.addEventListener("popstate", backOrForward);
    return () => {
      document.removeEventListener("click", click, true);
      window.removeEventListener("popstate", backOrForward);
    };
  }, [location]);
  return pending.location === location &&
    pending.destination &&
    pending.destination !== location.pathname + location.search ? (
    <LoadingProgress label="Loading page…" />
  ) : null;
}
