/** Someone who travelled or sent something before is known by the phone: the name need not be typed again. */

/** The two ways a phone can be stored, "0911..." and "+251911...", or null while the number is not whole. */
export function phoneForms(typed: string): [string, string] | null {
  const m = /^(?:\+?251|0)([1-9]\d{8})$/.exec(typed.replace(/[\s-]/g, ""));
  return m ? [`0${m[1]}`, `+251${m[1]}`] : null;
}

/** The name given last, from the newest of the records found. */
export function latestName(found: readonly { name: string | null; at: string }[]): string | null {
  const named = found.filter((f) => f.name?.trim());
  if (named.length === 0) return null;
  return named.reduce((a, b) => (Date.parse(b.at) > Date.parse(a.at) ? b : a)).name!.trim();
}
