/**
 * Motion engine — Lenis smooth scroll.
 *
 * Scroll reveals are CSS view timelines (see global.css). They use the
 * same data-attributes:
 *   data-reveal              → rise + fade + de-blur into view
 *   data-reveal="fade"       → fade + de-blur only (no translate)
 *   data-reveal-stagger      → stagger direct children into view
 *   data-parallax="0.15"     → gentle scroll drift (value = strength)
 *
 * Fail-safe: the `.motion` class is added to <html> before paint (BaseLayout)
 * only when motion is allowed. It turns on the CSS view-timeline reveals.
 * Content stays visible without that class. Any error here strips it.
 */
import Lenis from "lenis";
import { onMotionChange } from "./motion-pref";

function bindParallax(instance: Lenis) {
  const els = Array.from(
    document.querySelectorAll<HTMLElement>("[data-parallax]"),
  );
  if (!els.length) return () => {};
  const update = () => {
    const vh = window.innerHeight || 1;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      const rel = (r.top + r.height / 2 - vh / 2) / vh;
      const strength = parseFloat(el.dataset.parallax || "0.15");
      el.style.transform = `translate3d(0, ${-rel * strength * 130}px, 0)`;
    }
  };
  const off = instance.on("scroll", update);
  window.addEventListener("resize", update);
  update();
  return () => {
    off();
    window.removeEventListener("resize", update);
  };
}

let anchorsBound = false;

/**
 * Uses the live Lenis instance. When it has been destroyed, the click is left
 * to the browser so hash links still scroll. Keyboard focus moves to the
 * destination, so "Skip to content" does not leave the next Tab press in the
 * header.
 */
function anchorScroll() {
  if (anchorsBound) return;
  anchorsBound = true;
  document.querySelectorAll<HTMLAnchorElement>('a[href*="#"]').forEach((a) => {
    const url = new URL(a.href, location.href);
    if (url.pathname !== location.pathname || !url.hash) return;
    a.addEventListener("click", (e) => {
      let target: HTMLElement | null = null;
      try {
        target = document.querySelector<HTMLElement>(url.hash);
      } catch {
        return;
      }
      if (!target) return;
      const current = lenis;
      if (!current) return;
      e.preventDefault();
      if (!target.hasAttribute("tabindex"))
        target.setAttribute("tabindex", "-1");
      current.scrollTo(target, { offset: -88 });
      history.pushState(null, "", url.hash);
      target.focus({ preventScroll: true });
    });
  });
}

let lenis: Lenis | null = null;
let rafId = 0;
let loopOn = false;
let booted = false;
let unparallax: (() => void) | null = null;

function publishLenis(instance: Lenis | null) {
  const w = window as unknown as { lenis?: Lenis };
  if (instance) w.lenis = instance;
  else delete w.lenis;
}

function raf(time: number) {
  if (!loopOn || !lenis) return;
  lenis.raf(time);
  rafId = requestAnimationFrame(raf);
}

/** A stopped Lenis 1.3 still calls preventDefault on wheel and touch. Destroy
 * it so Pause gives the browser its scroll back, then build a new one on Play. */
function destroyLenis() {
  loopOn = false;
  cancelAnimationFrame(rafId);
  rafId = 0;
  unparallax?.();
  unparallax = null;
  lenis?.destroy();
  lenis = null;
  publishLenis(null);
}

function createLenis(): Lenis {
  const instance = new Lenis({
    lerp: 0.12,
    wheelMultiplier: 0.9,
    smoothWheel: true,
  });
  lenis = instance;
  publishLenis(instance);
  unparallax = bindParallax(instance);
  return instance;
}

function startLoop() {
  if (!lenis || loopOn) return;
  loopOn = true;
  rafId = requestAnimationFrame(raf);
}

function stopLoop() {
  destroyLenis();
}

function resumeAfterBoot() {
  if (!document.documentElement.classList.contains("motion")) return;
  destroyLenis();
  createLenis();
  startLoop();
  lenis?.scrollTo(0, { immediate: true });
}

function bootMotion() {
  const root = document.documentElement;
  if (!root.classList.contains("motion")) return;
  if (!booted) {
    booted = true;
    try {
      anchorScroll();
    } catch (err) {
      root.classList.remove("motion");
      console.error("[motion] disabled:", err);
      return;
    }
  }

  if (root.classList.contains("booting")) {
    // The boot overlay already locks scroll. Do not leave a stopped Lenis
    // installed: its wheel listener would outlive the overlay.
    destroyLenis();
    let resumed = false;
    const resume = () => {
      if (resumed) return;
      resumed = true;
      window.clearTimeout(fallback);
      resumeAfterBoot();
    };
    window.addEventListener("boot:done", resume, { once: true });
    const fallback = window.setTimeout(resume, 6500);
    return;
  }

  if (!lenis) createLenis();
  startLoop();
}

export function initMotion() {
  const root = document.documentElement;
  root.setAttribute("data-motion-ready", "");
  if (root.classList.contains("motion")) bootMotion();

  onMotionChange((on) => {
    if (on) bootMotion();
    else stopLoop();
  });
}
