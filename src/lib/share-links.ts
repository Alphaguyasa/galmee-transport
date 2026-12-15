/**
 * Links that hand a ready message to the phone's own SMS app or to Telegram. The office sends
 * from its own phone; nothing is sent by the app itself.
 */

/**
 * `sms:` link with the message as the body. Android and iOS both read `?body=`; the number keeps
 * only digits and a leading +, so a phone typed with spaces or dashes still works.
 */
export function smsHref(phone: string, body: string): string {
  const number = phone.trim().replace(/(?!^\+)[^\d]/g, "");
  return `sms:${number}?body=${encodeURIComponent(body)}`;
}

/** Telegram's share page with the whole message as the shared text (Telegram needs the `url` field). */
export function telegramShareHref(text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(text)}`;
}
