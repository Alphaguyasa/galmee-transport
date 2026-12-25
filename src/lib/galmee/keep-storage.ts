/**
 * A phone that is full throws away what websites keep on it, all of one site at once, unless the site asked to stay.
 * Asked when the first entry waits on the phone: from then on there is something that must not be lost. Most browsers
 * decide by themselves (an installed app is kept); a refusal changes nothing. Self-contained: other apps copy it.
 */
let asked = false;

export function askToKeep(storage: Pick<StorageManager, "persist"> | undefined = typeof navigator === "undefined" ? undefined : navigator.storage): void {
  if (asked || typeof storage?.persist !== "function") return;
  asked = true;
  storage.persist().catch(() => undefined);
}
