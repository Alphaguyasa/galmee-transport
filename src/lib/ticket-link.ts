/** The link behind the second code on a ticket: it opens the ticket in the Galmee bot on the passenger's own Telegram. */
export function ticketLink(bot: string | null, ticketId: string): string | null {
  if (!bot || !/^[A-Za-z0-9_]{5,32}$/.test(bot)) return null;
  const id = ticketId.toLowerCase().replace(/-/g, "");
  return /^[0-9a-f]{32}$/.test(id) ? `https://t.me/${bot}?start=tk_${id}` : null;
}
