import "fake-indexeddb/auto";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { db } from "../lib/db";
import { lastTrialStatus, rememberInvite } from "../lib/trial";
import { saveFocus } from "./focus";
import ChatPane from "./ChatPane";

vi.mock("../lib/useSmoothText", () => ({ useSmoothText: (text: string) => ({ text, caughtUp: true, flush: () => {} }) }));

const book = { id: "trial", name: "Private notebook", createdAt: 1, updatedAt: 1 };
const invite = "a".repeat(24);
const myCode = "b".repeat(24);
const network = vi.fn<typeof fetch>();
beforeEach(async () => {
  vi.stubEnv("VITE_STUDY_TRIAL", "1");
  vi.stubGlobal("fetch", network);
  localStorage.clear();
  sessionStorage.clear();
  await db.notebooks.put(book);
  await db.sources.bulkPut(["selected", "excluded"].map((id) => ({
    id, notebookId: book.id, title: id + " title", content: id + " text", kind: "txt" as const,
    chars: 13, tokens: 4, addedAt: 1,
  })));
  saveFocus(book.id, ["selected"]);
  history.replaceState(null, "", "/studio?invite=" + invite);
  rememberInvite();
});
afterEach(async () => {
  network.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await db.messages.clear();
  await db.chatSessions.clear();
});

it("requires a deliberate trial click, sends focused excerpts only, saves citations and copies a private invite", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  network.mockResolvedValueOnce(Response.json({
    content: [{ type: "text", text: "A brief summary.", citations: [{ document_index: 0, cited_text: "selected text" }] }],
    remaining: 2, invite: myCode,
  }));
  render(<ChatPane notebook={book} sourcesVersion={1} onNavigateSources={() => {}} />);
  const start = await screen.findByRole("button", { name: "Try a free summary and quiz" });
  await waitFor(() => expect(start).toBeEnabled());
  expect(network).not.toHaveBeenCalled();
  fireEvent.click(start);
  const copy = await screen.findByRole("button", { name: "Copy invite link" });
  expect(lastTrialStatus()).toEqual({ remaining: 2, invite: myCode });
  expect(network).toHaveBeenCalledTimes(1);
  const [url, init] = network.mock.calls[0];
  expect(url).toBe("/api/anthropic?p=trial");
  expect(JSON.parse(String(init?.body))).toEqual({
    device: expect.stringMatching(/^[a-f0-9]{32}$/), invite, excerpts: ["selected text"], question: expect.stringMatching(/three short practice questions/),
  });
  await waitFor(async () => expect((await db.messages.filter((m) => m.role === "assistant").first())?.citations?.[0].sourceId).toBe("selected"));
  fireEvent.click(copy);
  expect(await screen.findByText(/Invite link copied/)).toBeVisible();
  expect(writeText).toHaveBeenCalledWith(location.origin + "/studio?invite=" + myCode);
});

it("does not offer the trial when the flag is off", async () => {
  vi.stubEnv("VITE_STUDY_TRIAL", "0");
  render(<ChatPane notebook={book} sourcesVersion={1} onNavigateSources={() => {}} />);
  await screen.findByText(/2 sources on your desk/);
  expect(screen.queryByRole("region", { name: "Study trial" })).not.toBeInTheDocument();
  expect(network).not.toHaveBeenCalled();
});
