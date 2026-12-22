"use client";

import { useEffect } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "https://api.campus360b.site";
const VISITOR_KEY = "c360_visiteur";
/** A real visit: the page stays visible this long. Link previews never run this code. */
const READ_MS = 4_000;

const visitorId = (): string => {
  try {
    const known = localStorage.getItem(VISITOR_KEY);
    if (known) return known;
    const created = crypto.randomUUID();
    localStorage.setItem(VISITOR_KEY, created);
    return created;
  } catch {
    return crypto.randomUUID();
  }
};

/** Tells the API that the link shared by a student (?ami=code) was opened by someone. */
export function ShareVisit() {
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("ami");
    if (!code || !/^[a-z0-9]{10}$/.test(code)) return;
    let seen = 0;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      seen += 500;
      if (seen < READ_MS) return;
      window.clearInterval(timer);
      void fetch(`${API_URL}/api/mobile/share/visit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, visitor: visitorId() }),
      }).catch(() => undefined);
    }, 500);
    return () => window.clearInterval(timer);
  }, []);
  return null;
}
