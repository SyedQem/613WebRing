/**
 * The single switch for "is this page allowed to move?".
 *
 * Motion is on only when all three agree: the page opted in (`data-motion="on"`
 * on <html>), the OS isn't asking for reduced motion, and the visitor hasn't
 * pressed "Pause animations" in the footer. The inline script in BaseLayout
 * resolves that before first paint and records the answer as the `motion` class
 * on <html>; everything that animates (CSS and JS) keys off that class.
 *
 * This module is the runtime half: it flips the switch when the footer control
 * is used and tells the running animations about it, so pausing takes effect
 * immediately instead of on the next page load.
 */

/** localStorage key holding the visitor's explicit choice ("off" | "on"). */
export const MOTION_KEY = "613:motion";
const EVENT = "613:motionchange";

const root = () => document.documentElement;

/** Whether animations may run right now. */
export function motionOn(): boolean {
  return root().classList.contains("motion");
}

/** True when the OS-level "reduce motion" setting is active. */
export function osReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Whether this page has any motion to control at all. */
export function pageHasMotion(): boolean {
  return root().getAttribute("data-motion") === "on";
}

function markRevealed(el: HTMLElement) {
  el.setAttribute("data-revealed", "");
  el.style.opacity = "1";
  el.style.transform = "none";
  el.style.filter = "none";
}

/**
 * Elements already on screen (or scrolled past) keep their revealed look when
 * motion is turned back on. Otherwise `html.motion [data-reveal]` hides them
 * again, including copy sitting above the viewport.
 */
function keepPassedReveals() {
  const line = (window.innerHeight || 0) * 0.92;
  document.querySelectorAll<HTMLElement>("[data-reveal]").forEach((el) => {
    if (el.getBoundingClientRect().top < line) markRevealed(el);
  });
  document
    .querySelectorAll<HTMLElement>("[data-reveal-stagger]")
    .forEach((box) => {
      if (box.getBoundingClientRect().top >= line) return;
      markRevealed(box);
      box.querySelectorAll<HTMLElement>(":scope > *").forEach(markRevealed);
    });
}

/**
 * OS reduced motion turned on after load. Stop movement without rewriting the
 * visitor's saved Pause/Play choice.
 */
export function applyOsReduced(): void {
  const el = root();
  const was = motionOn();
  el.classList.remove("motion", "booting");
  if (was) window.dispatchEvent(new CustomEvent(EVENT, { detail: false }));
}

/** Apply motion. `persist` is false when the OS preference changes and the
 * visitor never saved a choice, so we do not write "on" into localStorage.
 * Turning motion on is refused while the OS asks for reduced motion. */
export function applyMotion(on: boolean, persist = true): boolean {
  if (on) keepPassedReveals();
  const allowed = on && pageHasMotion() && !osReducedMotion();
  if (persist) {
    try {
      localStorage.setItem(MOTION_KEY, on ? "on" : "off");
    } catch {
      /* storage blocked — the choice still applies for this page view */
    }
  }
  if (on) root().removeAttribute("data-motion-user");
  else root().setAttribute("data-motion-user", "off");
  if (allowed !== motionOn()) {
    root().classList.toggle("motion", allowed);
    // A boot sequence in flight is motion too.
    if (!allowed) root().classList.remove("booting");
    window.dispatchEvent(new CustomEvent(EVENT, { detail: allowed }));
  }
  return allowed;
}

/** Persist the visitor's choice and apply it live. */
export function setMotion(on: boolean): boolean {
  return applyMotion(on, true);
}

/** Run `cb` whenever motion is switched on or off. Returns an unsubscribe. */
export function onMotionChange(cb: (on: boolean) => void): () => void {
  const handler = (e: Event) => cb((e as CustomEvent<boolean>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
