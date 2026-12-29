import "fake-indexeddb/auto";
import { expect, it, vi } from "vitest";
import { db } from "./db";
import { exportBackup } from "./backup";
import { saveTextFile } from "./saveFile";
import { useSettings } from "./settings";
import { backupDue } from "./backupStatus";
import { sanitizeAnalytics } from "./analytics";

vi.mock("./saveFile", () => ({ saveTextFile: vi.fn() }));

it("only advances the full backup timestamp when a snapshot is saved", async () => {
  await db.notebooks.put({ id: "backup", name: "Lecture", createdAt: 1, updatedAt: 1 });
  vi.mocked(saveTextFile).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  expect(await exportBackup()).toBe(false);
  expect(useSettings.getState().lastBackupAt).toBe(0);
  expect(await exportBackup()).toBe(true);
  const saved = JSON.parse(vi.mocked(saveTextFile).mock.calls[1][0]);
  expect(saved.data.notebooks).toContainEqual(expect.objectContaining({ id: "backup" }));
  expect(useSettings.getState().lastBackupAt).toBeGreaterThan(0);
});

it("only reminds again after work changes and a week has passed", () => {
  const week = 604800000;
  expect(backupDue(0, 0)).toBe(false);
  expect(backupDue(0, 1)).toBe(true);
  expect(backupDue(5, 6, week)).toBe(false);
  expect(backupDue(5, 6, week + 5)).toBe(true);
  expect(backupDue(5, 5, week + 5)).toBe(false);
});

it("removes identifiers, referral codes and shared secrets from analytics", () => {
  const view = (url: string) => sanitizeAnalytics({ type: "pageview", url });
  expect(view("/studio/id?work=private#secret")?.url).toBe(location.origin + "/studio/notebook");
  expect(view("/studio?invite=private")?.url).toBe(location.origin + "/studio");
  expect(view("/practice#study=secret")).toBeNull();
  expect(view("/auth/openrouter/callback?code=secret")).toBeNull();
});
