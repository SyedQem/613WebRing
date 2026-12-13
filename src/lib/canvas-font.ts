/**
 * Canvas text has to name a real @font-face family. Astro's font API registers
 * generated names (see the built CSS) and publishes the stack on :root as
 * --font-jetbrains-mono and --font-space-grotesk. A literal "JetBrains Mono"
 * or "Space Grotesk" does not match those faces.
 */

const LOAD_TIMEOUT_MS = 1500;

/** The stack Astro emitted, or `fallback` when the variable is missing. */
export function canvasFontStack(variable: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(variable)
    .trim();
  return value || fallback;
}

/** First family in a stack, quotes included when the name has spaces. */
function firstFamily(stack: string): string {
  const quoted = stack.match(/^\s*("[^"]+"|'[^']+')/);
  if (quoted) return quoted[1];
  return stack.split(",")[0]?.trim() || stack;
}

/**
 * Read the stack and wait until that face is ready to paint. Resolves with the
 * stack either way, so a slow or missing file cannot hold the canvas forever.
 */
export function loadCanvasFont(
  variable: string,
  fallback: string,
  weight = "400",
): Promise<string> {
  const stack = canvasFontStack(variable, fallback);
  if (typeof document === "undefined" || !document.fonts) {
    return Promise.resolve(stack);
  }
  const family = firstFamily(stack);
  const loaded = document.fonts
    .load(`${weight} 16px ${family}`)
    .then(() => stack)
    .catch(() => stack);
  const timed = new Promise<string>((resolve) => {
    window.setTimeout(() => resolve(stack), LOAD_TIMEOUT_MS);
  });
  return Promise.race([loaded, timed]);
}
