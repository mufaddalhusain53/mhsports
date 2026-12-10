import { useEffect, useRef } from "react";

export function useVisibleRefresh(refresh: () => void, blocked: boolean) {
  const pending = useRef(false);

  useEffect(() => {
    function refreshIfReady() {
      if (pending.current && !blocked && document.visibilityState === "visible") {
        pending.current = false;
        refresh();
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        pending.current = true;
        refreshIfReady();
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    const timer = pending.current && !blocked ? window.setTimeout(refreshIfReady, 0) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [blocked, refresh]);
}
