"use client";

/**
 * The reference a form sends along so that the same entry sent twice counts once. The server draws the page with one
 * random value and the phone starts with another; React leaves the first in the field and swaps it for the second at the
 * next change on the screen, so a form sent again after a lost answer would carry a new reference and count twice. Here
 * the field holds the phone's own value from the start. It also keeps a page opened from the phone's copy from sending
 * the reference of an earlier entry again.
 */
export function ClientRefInput({ value }: { value: string }) {
  return (
    <input
      type="hidden"
      name="clientRef"
      value={value}
      suppressHydrationWarning
      ref={(field) => {
        if (field) field.value = value;
      }}
    />
  );
}
