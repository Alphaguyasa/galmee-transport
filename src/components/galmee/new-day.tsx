"use client";

import { useEffect } from "react";
import { hasTyped, isLeaving, isStale } from "@/lib/galmee/new-day";

type Field = HTMLInputElement | HTMLTextAreaElement;
const isText = (el: EventTarget | null): el is Field =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !["checkbox", "radio", "hidden", "button", "submit", "file", "search"].includes(el.type));

/**
 * Mount once beside <NotSent>: a page nobody touched since yesterday is loaded anew, so "today" is today again. Never
 * with something typed in it, without a network (the kept copy would be just as old), or on a wall screen.
 */
export function NewDay() {
  useEffect(() => {
    let lastUsed = Date.now();
    let going = false;
    let leftAt: number | null = null;
    const typed = new Set<Field>();
    const look = () => {
      if (going || isLeaving(leftAt, Date.now()) || document.visibilityState !== "visible" || !navigator.onLine || document.fullscreenElement) return;
      if (!isStale(lastUsed, Date.now()) || hasTyped(typed)) return;
      going = true;
      window.location.reload();
    };
    // Looked at before it counts as used: the first tap of the morning must not make an old page look fresh.
    const use = () => {
      look();
      lastUsed = Date.now();
    };
    const type = (e: Event) => {
      if (isText(e.target)) typed.add(e.target);
    };
    // Somebody is on the way to another page, which comes fresh anyway: loading this one anew would win over it.
    // Only for a while: a text message, a call or a download says "leaving" too, and the page stays.
    const leave = () => {
      leftAt = Date.now();
    };
    // Brought back by "back" exactly as it was left.
    const back = () => {
      going = false;
      leftAt = null;
      look();
    };
    const timer = setInterval(look, 60_000);
    window.addEventListener("beforeunload", leave);
    window.addEventListener("pageshow", back);
    document.addEventListener("visibilitychange", look);
    window.addEventListener("online", look);
    document.addEventListener("pointerdown", use, true);
    document.addEventListener("keydown", use, true);
    document.addEventListener("input", type, true);
    return () => {
      clearInterval(timer);
      window.removeEventListener("beforeunload", leave);
      window.removeEventListener("pageshow", back);
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("online", look);
      document.removeEventListener("pointerdown", use, true);
      document.removeEventListener("keydown", use, true);
      document.removeEventListener("input", type, true);
    };
  }, []);
  return null;
}
