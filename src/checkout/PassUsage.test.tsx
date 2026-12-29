import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { STUDY_PLANS } from "../lib/paypal";
import { estimateUses, PassBalance, PassPreview } from "./PassUsage";
import { trackEvent } from "../lib/analytics";

vi.mock("../lib/analytics", () => ({ trackEvent: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  localStorage.removeItem("comtus:monthly-preference-v1");
});

it("models the included allowance independently from repeat price and reacts to model choice", () => {
  const plan = STUDY_PLANS[0];
  render(<PassPreview plan={plan} />);
  expect(screen.getByText(/166 short answers/)).toBeTruthy();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "claude-opus-5-5" } });
  expect(screen.getByText(/59 short answers/)).toBeTruthy();
  expect(estimateUses(0, "claude-opus-5-5").exams).toBe(0);
  expect(screen.queryByText(/prefer monthly/)).toBeNull();
});

it("requires room for the last reservation even when an average answer costs less", () => {
  expect(estimateUses(100_000_000, "claude-sonnet-5-5").questions).toBe(0);
  expect(estimateUses(181_696_000, "claude-sonnet-5-5").questions).toBe(1);
  expect(estimateUses(195_696_000, "claude-sonnet-5-5").questions).toBe(2);
});

it("records a single optional preference without contacting checkout", () => {
  vi.stubEnv("VITE_MONTHLY_SURVEY", "1");
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  render(<PassPreview plan={STUDY_PLANS[0]} />);
  fireEvent.click(screen.getByText(/I’d prefer monthly/));
  expect(trackEvent).toHaveBeenCalledWith("billing_preference", { choice: "monthly" });
  expect(screen.getByRole("status").textContent).toContain("No subscription");
  expect(request).not.toHaveBeenCalled();
});

it("warns for a low balance and handles revocation on refresh", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ remaining: 1, total: 10, kind: "requests" }))
    .mockResolvedValueOnce(new Response(null, { status: 401 })));
  render(<PassBalance token="test" />);
  expect(await screen.findByText(/Low balance/)).toBeTruthy();
  fireEvent.click(screen.getByText("Refresh balance"));
  expect(await screen.findByText(/revoked/)).toBeTruthy();
  expect(screen.queryByText(/Low balance/)).toBeNull();
});
