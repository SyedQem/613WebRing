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

function parallax(lenis: Lenis) {
  const els = Array.from(
    document.querySelectorAll<HTMLElement>("[data-parallax]"),
  );
  if (!els.length) return;
  const update = () => {
    const vh = window.innerHeight || 1;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      const rel = (r.top + r.height / 2 - vh / 2) / vh; // -0.5..0.5 through view
      const strength = parseFloat(el.dataset.parallax || "0.15");
      el.style.transform = `translate3d(0, ${-rel * strength * 130}px, 0)`;
    }
  };
  lenis.on("scroll", update);
  window.addEventListener("resize", update);
  update();
}

/**
 * Same-page anchor links. Lenis scrolls smoothly, and keyboard focus moves to
 * the destination. Otherwise "Skip to content" scrolls the page but leaves the
 * next Tab press back in the header.
 */
function anchorScroll(lenis: Lenis) {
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
      e.preventDefault();
      if (!target.hasAttribute("tabindex"))
        target.setAttribute("tabindex", "-1");
      lenis.scrollTo(target, { offset: -88 });
      history.pushState(null, "", url.hash);
      target.focus({ preventScroll: true });
    });
  });
}

let lenis: Lenis | null = null;
let rafId = 0;
let loopOn = false;
let booted = false;

function raf(time: number) {
  if (!loopOn || !lenis) return;
  lenis.raf(time);
  rafId = requestAnimationFrame(raf);
}

function startLoop() {
  if (!lenis || loopOn) return;
  loopOn = true;
  lenis.start();
  rafId = requestAnimationFrame(raf);
}

function stopLoop() {
  loopOn = false;
  cancelAnimationFrame(rafId);
  lenis?.stop();
}

function bootMotion() {
  if (booted) {
    startLoop();
    return;
  }
  booted = true;
  try {
    lenis = new Lenis({
      lerp: 0.12,
      wheelMultiplier: 0.9,
      smoothWheel: true,
    });
    (window as unknown as { lenis?: Lenis }).lenis = lenis;

    if (document.documentElement.classList.contains("booting")) {
      lenis.stop();
      let resumed = false;
      const resume = () => {
        if (resumed || !lenis) return;
        resumed = true;
        window.clearTimeout(fallback);
        if (!document.documentElement.classList.contains("motion")) return;
        startLoop();
        lenis.scrollTo(0, { immediate: true });
      };
      window.addEventListener("boot:done", resume, { once: true });
      const fallback = window.setTimeout(resume, 6500);
    } else {
      startLoop();
    }

    parallax(lenis);
    anchorScroll(lenis);
  } catch (err) {
    document.documentElement.classList.remove("motion");
    console.error("[motion] disabled:", err);
  }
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
