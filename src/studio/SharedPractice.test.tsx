import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import SharedPractice from "./SharedPractice";
import SharePractice from "./SharePractice";
import CloudSyncPanel from "./CloudSyncPanel";
import DataTrustPanel from "./DataTrustPanel";
import { NOTEBOOK_SYNCED } from "../lib/activity";
import { getStorageStats } from "../lib/storageStats";
import { createSync, readPairing, rememberPairing, syncNotebook } from "../lib/cloudSync";
import { groupScores, submitScore } from "../lib/cloudSlot";
import { publishPractice } from "../lib/sharedPractice";

vi.mock("../lib/storageStats", async (get) => ({
  ...await get<typeof import("../lib/storageStats")>(),
  getStorageStats: vi.fn(),
}));
vi.mock("../lib/backupStatus", () => ({ useBackupReminder: () => false }));

vi.mock("../lib/cloudSync", async (get) => ({
  ...await get<typeof import("../lib/cloudSync")>(),
  createSync: vi.fn(async () => ({ notebookId: "n", code: "A".repeat(48) })),
  syncNotebook: vi.fn(),
}));
vi.mock("../lib/cloudSlot", async (get) => ({
  ...await get<typeof import("../lib/cloudSlot")>(),
  groupScores: vi.fn(async () => [1]),
  sealScore: vi.fn(async () => "sealed"),
  submitScore: vi.fn(),
}));
vi.mock("../lib/sharedPractice", () => ({
  publishPractice: vi.fn(async () => "https://example.test/practice#study=example"),
  loadPractice: vi.fn(async () => ({
    code: "test",
    practice: { title: "Section one", items: [
      { front: "Colour?", options: ["Blue", "Red"], correct: 1, back: "Red." },
      { front: "Capital?", back: "London" },
    ] },
  })),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ configured: true })));
  rememberPairing(null);
});

afterEach(() => vi.unstubAllGlobals());

it("refreshes an open data panel when a background sync renames the notebook", async () => {
  const stats = (name: string) => ({
    notebooks: [{ id: "n", name, updatedAt: 1, sources: 1, messages: 0, generations: 0, chunks: 1, bytes: 200 }],
    totalBytes: 200, usageBytes: null, quotaBytes: null,
  });
  vi.mocked(getStorageStats).mockResolvedValueOnce(stats("Before")).mockResolvedValue(stats("After"));
  const panel = render(<DataTrustPanel open />);
  await screen.findByLabelText("Delete Before");
  window.dispatchEvent(new CustomEvent(NOTEBOOK_SYNCED, { detail: "n" }));
  await screen.findByLabelText("Delete After");
  panel.rerender(<DataTrustPanel open={false} />);
  window.dispatchEvent(new CustomEvent(NOTEBOOK_SYNCED, { detail: "n" }));
  expect(getStorageStats).toHaveBeenCalledTimes(2);
});

it("offers downloads before any upload when the preview lacks storage and retries on request", async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ configured: false }));
  render(<SharePractice generation={{ id: "g", notebookId: "n", title: "Quiz", kind: "quiz", createdAt: 1, payload: {} }} />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText("Share practice"));
  await screen.findByText(/choose Download/);
  expect(screen.queryByText("Create study link")).toBeNull();
  expect(publishPractice).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Try again"));
  await screen.findByText("Create study link");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("does not ask for a private code when sync is unavailable", async () => {
  vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
  render(<CloudSyncPanel notebooks={[]} />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Encrypted cloud sync"));
  await screen.findByText(/choose Export notebook/);
  expect(screen.queryByLabelText("Private sync code")).toBeNull();
  expect(createSync).not.toHaveBeenCalled();
});

it("takes a mixed set without automatic submission and shares the score only on request", async () => {
  render(<MemoryRouter initialEntries={["/practice#study=test"]}><SharedPractice /></MemoryRouter>);
  fireEvent.click(await screen.findByText("Red"));
  expect(screen.getByText("Correct")).toBeTruthy();
  fireEvent.click(screen.getByText("Next"));
  fireEvent.click(screen.getByText("Reveal answer"));
  fireEvent.click(screen.getByText("Needs practice"));
  expect(screen.getByText("You got 1 out of 2")).toBeTruthy();
  expect(submitScore).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Share my score"));
  await screen.findByText(/Group average: 1.0/);
  expect(submitScore).toHaveBeenCalledWith("test", "sealed");
  expect(groupScores).toHaveBeenCalledWith("test", 2);
  fireEvent.click(screen.getByText("Practice again"));
  expect(screen.getByText("Colour?")).toBeTruthy();
});

it("asks before publishing the practice snapshot", async () => {
  render(<SharePractice generation={{ id: "g", notebookId: "n", title: "Quiz", kind: "quiz", createdAt: 1, payload: {} }} />);
  fireEvent.click(screen.getByLabelText("Share practice"));
  expect(publishPractice).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByText("Create study link"));
  await screen.findByLabelText("Study link");
  expect(publishPractice).toHaveBeenCalledTimes(1);
});

it("keeps automatic sync off until explicitly enabled and allows forgetting the code", async () => {
  render(<CloudSyncPanel notebooks={[{ id: "n", name: "Physics" }]} />);
  fireEvent.click(screen.getByText("Encrypted cloud sync"));
  fireEvent.change(await screen.findByLabelText("Notebook to sync"), { target: { value: "n" } });
  fireEvent.click(screen.getByText("Create encrypted copy"));
  const checkbox = await screen.findByLabelText(/Store the code/);
  expect(screen.getByText(/removed items can return/)).toBeTruthy();
  expect(createSync).toHaveBeenCalledWith("n");
  expect(readPairing()).toBeNull();
  expect(syncNotebook).not.toHaveBeenCalled();
  fireEvent.click(checkbox);
  await waitFor(() => expect(readPairing()?.notebookId).toBe("n"));
  fireEvent.click(checkbox);
  await waitFor(() => expect(readPairing()).toBeNull());
});
