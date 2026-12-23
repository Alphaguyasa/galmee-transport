"use client";

import { startTransition, useEffect, useRef, type ComponentProps } from "react";

/**
 * A form for a server action that keeps what was typed when the answer is a refusal. React empties an `action=` form after
 * every answer, also after "this phone is taken" or a wrong password, and everything has to be typed again. Here the form is
 * sent by hand once the page runs; before that `action` still catches an early tap. `emptyWhen` turning true (saved, and the
 * form stays on the screen for the next one) empties it. Copied unchanged between the Galmee apps.
 */
export function KeptForm({ action, emptyWhen = false, onSubmit, ...props }: Omit<ComponentProps<"form">, "action"> & { action: (data: FormData) => void; emptyWhen?: unknown }) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    // Each answer is a new object, so a second save in a row empties it again.
    if (emptyWhen) form.current?.reset();
  }, [emptyWhen]);
  return (
    <form
      {...props}
      ref={form}
      action={action}
      onSubmit={(e) => {
        onSubmit?.(e);
        if (e.defaultPrevented) return;
        e.preventDefault();
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => action(data));
      }}
    />
  );
}
