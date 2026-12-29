import Dexie from "dexie";
import { useEffect, useState } from "react";
import { db } from "./db";
import { useSettings } from "./settings";

const CHANGED = "comtus:last-edit";
const WEEK = 7 * 86_400_000;

// Includes card reviews, restored records and edits that don't touch a notebook.
Dexie.on("storagemutated", (parts) => {
  if (!Object.keys(parts).some((key) => key.startsWith("idb://comtus/"))) return;
  try {
    localStorage.setItem(CHANGED, String(Date.now()));
  } catch {
    // The reminder also checks the notebook index if storage is restricted.
  }
});

export function backupDue(saved: number, changed: number, now = Date.now()) {
  return changed > saved && (!saved || now - saved >= WEEK);
}

export function useBackupReminder() {
  const saved = useSettings((s) => s.lastBackupAt) ?? 0;
  const [due, setDue] = useState(false);
  useEffect(() => {
    let active = true;
    async function refresh() {
      const latest = await db.notebooks.orderBy("updatedAt").last();
      let changed = latest?.updatedAt ?? 0;
      try {
        if (latest) changed = Math.max(changed, Number(localStorage.getItem(CHANGED)) || 0);
      } catch {
        // Indexed timestamps are still available.
      }
      if (active) setDue(backupDue(saved, changed));
    }
    const check = () => void refresh().catch(() => { if (active) setDue(false); });
    check();
    Dexie.on("storagemutated", check);
    window.addEventListener("focus", check);
    return () => {
      active = false;
      Dexie.on.storagemutated.unsubscribe(check);
      window.removeEventListener("focus", check);
    };
  }, [saved]);
  return due;
}
