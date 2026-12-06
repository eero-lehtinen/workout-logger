import { useAccount } from "./account.ts";
import { usePreference } from "./preference.ts";

const KEY = "measurement-consent";
const ANSWERS = ["given", "unasked"] as const;

/**
 * The sign-in consent names body measurements. A sign-in that passed it
 * records that here, so only a session older than that text is asked again.
 */
export function rememberMeasurementConsent() {
  try {
    localStorage.setItem(KEY, "given");
  } catch {
    // Storage is blocked: the question is asked again, which is the safe side.
  }
}

/**
 * Whether this device must still ask before it stores measurements: it is
 * signed in, so they sync, and its sign-in predates the consent text that
 * names them (docs/privacy.md#consent). `give` records the answer.
 *
 * It also asks while the account isn't known, before the account check
 * answers or after it failed: a value saved then would upload once a check
 * finds a session.
 */
export function useMeasurementConsent(): { needed: boolean; give: () => void } {
  const account = useAccount();
  const [answer, set] = usePreference(KEY, ANSWERS, "unasked");
  return {
    needed: account.status !== "signed-out" && answer !== "given",
    give: () => set("given"),
  };
}
