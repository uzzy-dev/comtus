import { useEffect } from "react";
import { readPairing, setSyncStatus, syncNotebook } from "../lib/cloudSync";

export default function AutoSync() {
  useEffect(() => {
    let running = false;
    async function tick() {
      const pair = readPairing();
      if (!pair || running || document.hidden || !navigator.onLine) return;
      running = true;
      let message: string;
      try {
        await syncNotebook(pair.code, pair.notebookId, true);
        message = "Synced at " + new Date().toLocaleTimeString();
      } catch {
        message = "Automatic sync failed. Try Sync now to check your connection or code.";
      } finally {
        running = false;
      }
      if (readPairing()?.code === pair.code) {
        setSyncStatus(message);
      }
    }
    const timer = window.setInterval(() => void tick(), 5 * 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return null;
}
