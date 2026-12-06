import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { cookieNoticeOpenEvent, cookieNoticeStorageKey } from "@/utils/cookieNotice";

export function CookieNotice() {
  const [visible, setVisible] = useState(() => {
    try {
      return localStorage.getItem(cookieNoticeStorageKey) !== "acknowledged";
    } catch {
      return true;
    }
  });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [openCount, setOpenCount] = useState(0);

  useEffect(() => {
    function reopen() {
      returnFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setVisible(true);
      setOpenCount((count) => count + 1);
    }
    window.addEventListener(cookieNoticeOpenEvent, reopen);
    return () => window.removeEventListener(cookieNoticeOpenEvent, reopen);
  }, []);

  useEffect(() => {
    if (visible && openCount > 0) {
      headingRef.current?.focus();
    }
  }, [visible, openCount]);

  function dismiss() {
    try {
      localStorage.setItem(cookieNoticeStorageKey, "acknowledged");
    } catch {
      // Keep the notice dismissed for this visit when browser storage is unavailable.
    }
    setVisible(false);
    if (returnFocusRef.current?.isConnected) {
      returnFocusRef.current.focus();
    }
  }

  if (!visible) {
    return null;
  }

  return (
    <section
      aria-labelledby="cookie-notice-heading"
      className="fixed inset-x-3 bottom-[calc(90px+env(safe-area-inset-bottom))] z-50 max-h-[60dvh] overflow-y-auto rounded-md border border-slate-600 bg-navy p-5 text-white shadow-xl sm:right-auto sm:left-6 sm:max-w-md lg:bottom-6 lg:p-6"
    >
      <h2
        id="cookie-notice-heading"
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
      >
        Cookies on AV Services
      </h2>
      <p className="mt-2 text-sm leading-6 text-slate-200">
        We use essential cookies to keep you signed in and support account security. We also
        remember your navigation preferences and that you have seen this notice.
      </p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <Link
          to="/privacy-policy#cookies-and-location"
          className="inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:text-slate-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          Read our Privacy Policy
        </Link>
        <button
          type="button"
          onClick={dismiss}
          className="min-h-11 rounded bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          Got it
        </button>
      </div>
    </section>
  );
}
