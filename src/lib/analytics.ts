import { track, type BeforeSend } from "@vercel/analytics";
import { isTauri } from "./desktop";

export const sanitizeAnalytics: BeforeSend = (event) => {
  try {
    const url = new URL(event.url, window.location.origin);
    if (!/^\/(studio(\/[^/]+)?|checkout|about|privacy|terms|contact|responsible-ai|study-companion)?$/.test(url.pathname)) return null;
    if (url.pathname.startsWith("/studio/")) url.pathname = "/studio/notebook";
    return { ...event, url: url.origin + url.pathname };
  } catch {
    return null;
  }
};

/** Web only — the desktop shell has
 *  no analytics endpoint, and a beacon there would be lost traffic. Never
 *  throws: measurement must not be able to break a purchase. */
export function trackEvent(
  name: string,
  data?: Record<string, string | number | boolean>,
): void {
  if (isTauri()) return;
  try {
    track(name, data);
  } catch {
    /* the app works without analytics */
  }
}
