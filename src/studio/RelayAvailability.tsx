import { useEffect, useState, type ReactNode } from "react";
import { cloudOrigin } from "../lib/cloudSlot";
import { Button } from "../ui";

// Mount only after an explicit request to share or sync. Never send a code or study data here.
export default function RelayAvailability({ children, fallback }: { children: ReactNode; fallback: string }) {
  const [state, setState] = useState<"checking" | "ready" | "missing" | "failed">("checking");
  useEffect(() => {
    if (state !== "checking") return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      controller.abort();
      setState("failed");
    }, 8000);
    async function check() {
      try {
        const response = await fetch(cloudOrigin() + "/api/relay?availability", {
          signal: controller.signal, cache: "no-store", redirect: "error",
        });
        if (!response.ok) throw new Error();
        const { configured } = await response.json();
        if (typeof configured !== "boolean") throw new Error();
        if (!controller.signal.aborted) setState(configured ? "ready" : "missing");
      } catch {
        if (!controller.signal.aborted) setState("failed");
      } finally {
        window.clearTimeout(timer);
      }
    }
    void check();
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [state]);

  if (state === "ready") return children;
  if (state === "checking") return <p role="status">Checking availability…</p>;
  return <>
    <p role="status">{state === "missing" ? "Cloud storage isn’t configured on this server." : "Couldn’t reach cloud storage."} {fallback}</p>
    <Button size="sm" variant="secondary" onClick={() => setState("checking")}>Try again</Button>
  </>;
}
