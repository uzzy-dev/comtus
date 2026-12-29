import { isTauri } from "./desktop";

const DEVICE = "comtus:trial-device";
const INVITE = "comtus:incoming-invite";
const STATUS = "comtus:trial-status";
const CODE = /^[a-f0-9]{24}$/;
export const trialEnabled = () => import.meta.env.VITE_STUDY_TRIAL === "1" && !isTauri();

/** Store only the first valid invite for this tab. No network calls on arrival. */
export function rememberInvite() {
  if (!trialEnabled()) return;
  const invite = new URL(location.href).searchParams.get("invite");
  if (!invite || !CODE.test(invite)) return;
  try {
    if (!sessionStorage.getItem(INVITE)) sessionStorage.setItem(INVITE, invite);
  } catch {
    // Browsers with storage blocked can still open the desk.
  }
}

export function trialIdentity() {
  try {
    let device = localStorage.getItem(DEVICE);
    if (!device || !/^[a-f0-9]{32}$/.test(device)) {
      device = crypto.randomUUID().replaceAll("-", "");
      localStorage.setItem(DEVICE, device);
    }
    return { device, invite: sessionStorage.getItem(INVITE) };
  } catch {
    throw new Error("Allow browser storage to use the study trial.");
  }
}

export interface TrialStatus {
  invite?: string;
  remaining: number;
}

/** A last-known display only. Every admission still checks the server. */
export function lastTrialStatus(): TrialStatus | undefined {
  if (!trialEnabled()) return;
  try {
    if (!localStorage.getItem(DEVICE)) return;
    const data = JSON.parse(localStorage.getItem(STATUS) || "null");
    if (data && Number.isInteger(data.remaining) && data.remaining >= 0 && data.remaining <= 4 &&
        typeof data.invite === "string" && CODE.test(data.invite)) return data;
  } catch {
    return undefined;
  }
}

export function rememberTrial(status: TrialStatus) {
  try {
    if (status.invite) localStorage.setItem(STATUS, JSON.stringify(status));
  } catch {
    // Storage may be full. The current session can still show the link.
  }
}

export function invitationLink(code: string) {
  if (!CODE.test(code)) throw new Error("Invalid invitation");
  return `${location.origin}/studio?invite=${code}`;
}
