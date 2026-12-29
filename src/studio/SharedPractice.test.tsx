import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import SharedPractice from "./SharedPractice";
import SharePractice from "./SharePractice";
import CloudSyncPanel from "./CloudSyncPanel";
import { createSync, readPairing, rememberPairing, syncNotebook } from "../lib/cloudSync";
import { groupScores, submitScore } from "../lib/cloudSlot";
import { publishPractice } from "../lib/sharedPractice";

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
  rememberPairing(null);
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
  render(<CloudSyncPanel notebooks={[{ id: "n", name: "Physics" }]} refresh={() => {}} />);
  fireEvent.click(screen.getByText("Encrypted cloud sync"));
  fireEvent.change(screen.getByLabelText("Notebook to sync"), { target: { value: "n" } });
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
