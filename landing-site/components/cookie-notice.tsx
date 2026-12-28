"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { COOKIE_NOTICE_KEY } from "@/lib/cookie-notice";

// Informational notice only: the site sets strictly necessary cookies (session,
// OAuth state), which need no consent. If a non-essential cookie is ever added,
// this must become a real accept/refuse banner that blocks it until accepted.
export function CookieNotice() {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(COOKIE_NOTICE_KEY) === "seen") setVisible(false);
    } catch {
      // Storage blocked: the notice stays visible.
    }
  }, []);

  if (!visible) return null;

  const close = () => {
    try {
      window.localStorage.setItem(COOKIE_NOTICE_KEY, "seen");
    } catch {
      // Storage blocked: the notice simply comes back next visit.
    }
    setVisible(false);
  };

  return (
    <div
      role="region"
      aria-label="Information sur les cookies"
      className="cookie-notice fixed bottom-4 left-4 right-4 sm:left-auto sm:max-w-sm z-50 rounded-xl border border-[var(--color-border)] bg-[var(--color-paper)] p-4 shadow-lg text-sm text-[var(--color-ink-light)]"
    >
      <p>
        Nous n&apos;utilisons que des cookies de connexion et de sécurité. Pas de publicité, pas de pistage.{" "}
        <Link href="/cookies" className="text-[var(--color-sienna)] underline">
          En savoir plus
        </Link>
      </p>
      <button
        type="button"
        onClick={close}
        className="mt-3 min-h-11 w-full rounded-lg bg-[var(--color-sienna)]/10 px-4 py-2 font-medium text-[var(--color-sienna)] hover:bg-[var(--color-sienna)]/15"
      >
        Compris
      </button>
    </div>
  );
}
