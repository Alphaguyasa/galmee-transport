/**
 * Saving on a bad connection. A server action whose request never got through (or whose answer never came) throws, and an
 * error thrown inside a React transition replaces the whole screen with the error page: everything typed is gone. On
 * Ethiopian mobile data that is an ordinary moment, not an accident, so every form and button goes through one of these:
 *
 *   const [state, formAction] = useActionState(steady(saveItem), undefined);
 *   start(steadily(async () => { const r = await saveNotes(values); ... }));
 *
 * The screen stays as it is with everything typed, and <NotSent> (mounted once in the signed-in frame) says what happened.
 * Real errors still go to the error page and its report. Self-contained: other Galmee apps copy src/lib/galmee unchanged.
 */

/** "offline": it never left the phone. "unsure": the connection broke on the way, it may have been saved. */
export type Lost = "offline" | "unsure";
export const LOST_EVENT = "galmee:not-sent";

/** The request failed on its way, or something between (a proxy, a captive portal) answered instead of the app. */
export function isConnectionLoss(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  // Redirects and "not found" travel as errors with a digest; so do errors of the app itself on the server.
  if ("digest" in e && e.digest) return false;
  if (e instanceof TypeError) return /fetch|network|load failed|connection|cancell?ed/i.test(e.message);
  return /unexpected response was received/i.test(e.message);
}

const isOnline = () => typeof navigator === "undefined" || navigator.onLine;

let lastForm: HTMLFormElement | null = null;
/** Remembers which form was sent last; called by <NotSent>. Returns the clean-up. */
export function watchForms(doc: Pick<Document, "addEventListener" | "removeEventListener"> = document): () => void {
  const note = (e: Event) => {
    lastForm = e.target as HTMLFormElement | null;
  };
  doc.addEventListener("submit", note, true);
  return () => {
    doc.removeEventListener("submit", note, true);
    lastForm = null;
  };
}

/** React empties a form after its action, whatever came of it. Not this time: what was typed was not saved. */
function keepTyped(form: Pick<HTMLFormElement, "addEventListener" | "removeEventListener"> | null, forMs = 3000): void {
  if (!form) return;
  const keep = (e: Event) => e.preventDefault();
  form.addEventListener("reset", keep);
  setTimeout(() => form.removeEventListener("reset", keep), forMs);
}

function announce(lost: Lost): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<Lost>(LOST_EVENT, { detail: lost }));
}

/** A form action for `useActionState`: a lost connection leaves the form and its last message as they were. */
export function steady<S>(action: (prev: S, data: FormData) => Promise<S>): (prev: S, data: FormData) => Promise<S> {
  return async (prev, data) => {
    const wasOnline = isOnline();
    try {
      return await action(prev, data);
    } catch (e) {
      if (!isConnectionLoss(e)) throw e;
      keepTyped(lastForm);
      announce(wasOnline ? "unsure" : "offline");
      return prev;
    }
  };
}

/** The body of a transition: a lost connection ends it quietly, with the screen as it was. */
export function steadily(body: () => Promise<void>): () => Promise<void> {
  return async () => {
    const wasOnline = isOnline();
    try {
      await body();
    } catch (e) {
      if (!isConnectionLoss(e)) throw e;
      announce(wasOnline ? "unsure" : "offline");
    }
  };
}

const STRINGS: Record<string, Record<Lost | "close", string>> = {
  en: {
    offline: "No internet. Nothing was sent, and what you typed is still here. Try again when the connection is back.",
    unsure: "The connection broke before an answer came. What you typed is still here, but it may already be saved: look at the list before you send it again.",
    close: "Close",
  },
  am: {
    offline: "ኢንተርኔት የለም። ምንም አልተላከም፤ የጻፉት እዚሁ አለ። ግንኙነቱ ሲመለስ እንደገና ይሞክሩ።",
    unsure: "መልስ ሳይመጣ ግንኙነቱ ተቋርጧል። የጻፉት እዚሁ አለ፤ ነገር ግን ተቀምጦ ሊሆን ይችላል። እንደገና ከመላክዎ በፊት ዝርዝሩን ይመልከቱ።",
    close: "ዝጋ",
  },
  om: {
    offline: "Interneetiin hin jiru. Wanti ergame hin jiru; kan barreessitan asuma jira. Yeroo walitti hidhamni deebi'u irra deebi'aa yaalaa.",
    unsure: "Deebiin osoo hin dhufin walitti hidhamni cite. Kan barreessitan asuma jira, garuu olkaa'amee ta'uu danda'a: osoo irra deebitanii hin ergin tarree ilaalaa.",
    close: "Cufi",
  },
};
export const lostStrings = (lang: string) => STRINGS[lang] ?? STRINGS.en;
