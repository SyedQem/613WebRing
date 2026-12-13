/**
 * Quiet rain: two depth layers of falling 0/1/613 glyphs.
 *
 * Far layer is small, dim, and slow. Near layer is larger. Trails fade out.
 * The content column is dimmed and the top and bottom edges fade. Scroll
 * shifts the layers (parallax) and eases fall speed up by at most 60%. It
 * never brightens glyphs. The loop idles at 15 fps and runs at 30 while
 * the page is scrolling.
 *
 * Peak glyph alpha under the text column is kept at or below 0.08.
 */

const LAYER_DEFS = [
  {
    cell: 14,
    speed: 26,
    alpha: 0.075,
    trail: 14,
    columnDensity: 0.5,
    parallax: 0.04,
  },
  {
    cell: 20,
    speed: 52,
    alpha: 0.15,
    trail: 12,
    columnDensity: 0.26,
    parallax: 0.1,
  },
] as const;

/** Font strings are built once. Each frame assigns them; a resize wipes canvas state. */
const LAYERS = LAYER_DEFS.map((layer) => ({
  ...layer,
  font: `${layer.cell * 0.92}px ui-monospace, "JetBrains Mono", monospace`,
}));

/** Lead glyph is brighter than the trail behind it. */
const HEAD_BOOST = 1.8;
/**
 * Dim inside the text column. 0.15 * 1.8 * 0.29 = 0.0783, under the 0.08 cap.
 * Phones do not use this. A viewport under 720px uses MOBILE_DIM.
 */
const CONTENT_DIM = 0.29;
/** Phones use MOBILE_DIM across the whole screen. 0.29 would hide the far
 * trail after about six cells. 0.55 keeps more of that trail, and the 0.08
 * clamp still caps the bright head. */
const MOBILE_DIM = 0.55;
const FPS = 30;
/** While the page is still, 15 fps is enough and cheaper on a phone. */
const IDLE_FPS = 15;
/** Near-layer head outside the text column. Same ceiling as the grid engine. */
const EDGE_ALPHA = 0.16;
const MAX_DPR = 1.5;
const COLOR = "160,166,180";
const FILL = `rgb(${COLOR})`;

/** 0 or 1 stays on a cell. Some columns drop a three-cell "613" token at the head. */
function glyphAt(
  seed: number,
  cell: number,
  trailIndex: number,
  layer: number,
): string {
  const token = hash(seed * 17 + layer * 3) > 0.55;
  // i = 0 is the lowest cell, so index from the top of the token.
  if (token && trailIndex < 3) return "613"[2 - trailIndex];
  return hash(seed * 131 + cell * 17 + layer) < 0.5 ? "0" : "1";
}

type Column = { x: number; head: number; seed: number; speed: number };

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function edgeFade(y: number, h: number): number {
  const band = Math.max(24, h * 0.12);
  if (y < band) return Math.max(0, y / band);
  if (y > h - band) return Math.max(0, (h - y) / band);
  return 1;
}

function contentDim(x: number, w: number, maxw: number): number {
  if (w < 720) return MOBILE_DIM;
  // maxw is --maxw from global.css, the content column width.
  const col = Math.min(maxw, w - 48);
  const left = (w - col) / 2;
  const right = left + col;
  const feather = 56;
  if (x <= left - feather || x >= right + feather) return 1;
  if (x >= left + feather && x <= right - feather) return CONTENT_DIM;
  const t =
    x < left + feather
      ? (x - (left - feather)) / (feather * 2)
      : (right + feather - x) / (feather * 2);
  return CONTENT_DIM + (1 - CONTENT_DIM) * (1 - Math.min(1, Math.max(0, t)));
}

export class RainEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private reduced: boolean;
  private dpr = 1;
  private cssW = 0;
  private cssH = 0;
  /** Content column width. Matches --maxw in global.css. */
  private contentMax = 1120;
  private columns: Column[][] = [];
  private raf = 0;
  private last = 0;
  private running = false;
  private disposed = false;
  private scrollY = 0;
  private smoothV = 0;
  private lastScrollY = 0;
  private lastScrollT = 0;
  private ro?: ResizeObserver;

  constructor(canvas: HTMLCanvasElement, reducedMotion: boolean) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) throw new Error("2D canvas context unavailable");
    this.ctx = ctx;
    this.reduced = reducedMotion;
    this.onScroll = this.onScroll.bind(this);
    this.onVisibility = this.onVisibility.bind(this);
    this.resize = this.resize.bind(this);
    this.frame = this.frame.bind(this);
  }

  start() {
    this.resize();
    this.ro = new ResizeObserver(this.resize);
    this.ro.observe(this.canvas);
    // The canvas is position:fixed and covers the viewport, so an
    // IntersectionObserver never reports it off-screen.
    window.addEventListener("scroll", this.onScroll, { passive: true });
    document.addEventListener("visibilitychange", this.onVisibility);
    this.lastScrollY = window.scrollY;
    this.lastScrollT = performance.now();
    this.scrollY = window.scrollY;
    this.draw();
    void document.fonts?.ready.then(() => {
      if (!this.disposed) this.draw();
    });
    this.sync();
  }

  destroy() {
    this.disposed = true;
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    window.removeEventListener("scroll", this.onScroll);
    document.removeEventListener("visibilitychange", this.onVisibility);
  }

  /**
   * Pause draws one still frame. Play resumes the idle 15 fps loop, and
   * scrolling lifts that to 30. The caller already folds in reduced motion.
   */
  setMotion(on: boolean) {
    this.reduced = !on;
    this.draw();
    this.sync();
  }

  private sync() {
    const should = !this.disposed && !this.reduced && !document.hidden;
    if (should === this.running) return;
    this.running = should;
    cancelAnimationFrame(this.raf);
    if (should) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  private onVisibility() {
    this.sync();
  }

  private onScroll() {
    const now = performance.now();
    const y = window.scrollY;
    const dt = Math.max(16, now - this.lastScrollT);
    const v = ((y - this.lastScrollY) / dt) * 1000;
    this.smoothV += (v - this.smoothV) * 0.18;
    this.lastScrollY = y;
    this.lastScrollT = now;
    this.scrollY = y;
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (r.width === this.cssW && r.height === this.cssH && dpr === this.dpr)
      return;
    // A phone address bar changes only the height, by well under 120px,
    // while the page scrolls. Rebuilding columns for that blanks the field.
    const addressBar =
      this.cssH > 0 &&
      r.width === this.cssW &&
      dpr === this.dpr &&
      r.width < 720 &&
      Math.abs(r.height - this.cssH) < 120;
    if (addressBar) return;
    const prevH = this.cssH;
    this.readContentMax();
    this.cssW = r.width;
    this.cssH = r.height;
    this.dpr = dpr;
    this.canvas.width = Math.floor(r.width * dpr);
    this.canvas.height = Math.floor(r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.buildColumns(prevH);
    // canvas.width just cleared the bitmap. Draw immediately so the field
    // is not blank until the next tick. Pause has no tick at all.
    this.draw();
  }

  /**
   * --maxw is read only on resize, not every frame. The dim column stays
   * put until the canvas size changes, even if the stylesheet value moves.
   */
  private readContentMax() {
    const raw = getComputedStyle(document.documentElement)
      .getPropertyValue("--maxw")
      .trim();
    const n = parseFloat(raw);
    this.contentMax = Number.isFinite(n) && n > 0 ? n : 1120;
  }

  private buildColumns(prevH: number) {
    this.columns = LAYERS.map((layer, li) => {
      const count = Math.max(1, Math.ceil(this.cssW / layer.cell));
      const cols: Column[] = [];
      for (let i = 0; i < count; i++) {
        const seed = hash(li * 10007 + i * 13 + 3);
        if (seed > layer.columnDensity) continue;
        const span = this.cssH + layer.trail * layer.cell;
        const prev = this.columns[li]?.find(
          (c) => Math.abs(c.x - i * layer.cell) < 2,
        );
        const head =
          prev && prevH
            ? (prev.head / (prevH + layer.trail * layer.cell)) * span
            : seed * span;
        cols.push({
          x: i * layer.cell,
          head,
          seed,
          speed: layer.speed * (0.82 + hash(seed * 50 + li) * 0.36),
        });
      }
      return cols;
    });
  }

  private frame(now: number) {
    if (!this.running) return;
    // The boot failsafe strips the motion class without a motion-change event.
    // Pause then sees motion already off and sends nothing, so the loop has
    // to notice the class itself.
    if (!document.documentElement.classList.contains("motion")) {
      this.reduced = true;
      this.draw();
      this.sync();
      return;
    }
    const scrolling = Math.abs(this.smoothV) > 30;
    const interval = 1000 / (scrolling ? FPS : IDLE_FPS);
    if (now - this.last >= interval) {
      const dt = interval / 1000;
      this.last = now - ((now - this.last) % interval);
      this.advance(dt);
      this.draw();
      // Let a flick decay instead of holding the boosted speed.
      this.smoothV *= 0.92;
    }
    this.raf = requestAnimationFrame(this.frame);
  }

  private advance(dt: number) {
    const ease = Math.min(Math.abs(this.smoothV) / 2500, 0.6);
    const mul = 1 + ease;
    const h = this.cssH;
    LAYERS.forEach((layer, li) => {
      const spanCells = Math.max(
        1,
        Math.ceil((h + layer.trail * layer.cell) / layer.cell),
      );
      const span = spanCells * layer.cell;
      for (const col of this.columns[li] ?? []) {
        col.head += col.speed * mul * dt;
        col.head = ((col.head % span) + span) % span;
      }
    });
  }

  private draw() {
    const { ctx, cssW: w, cssH: h } = this;
    ctx.clearRect(0, 0, w, h);
    // canvas.width in resize() clears fill, baseline, and font. Set them
    // on every frame. The strings themselves are built once.
    ctx.fillStyle = FILL;
    ctx.textBaseline = "top";

    LAYERS.forEach((layer, li) => {
      ctx.font = layer.font;
      const shift = this.scrollY * layer.parallax;
      const spanCells = Math.max(
        1,
        Math.ceil((h + layer.trail * layer.cell) / layer.cell),
      );
      for (const col of this.columns[li] ?? []) {
        const dim = contentDim(col.x, w, this.contentMax);
        const headCell = Math.floor((col.head - shift) / layer.cell);
        for (let i = 0; i < layer.trail; i++) {
          const cell = headCell - i;
          const wrapped = ((cell % spanCells) + spanCells) % spanCells;
          const y = wrapped * layer.cell;
          if (y > h) continue;
          const trail = i === 0 ? HEAD_BOOST : Math.max(0, 1 - i / layer.trail);
          const fade = edgeFade(y, h);
          let a = layer.alpha * trail * fade * dim;
          // Under the text column, peak alpha stays at or below 0.08. Outside
          // it, the near-layer head would be 0.27; cap that at 0.16 so edge
          // glyphs match the hardened grid and do not outshine nearby copy.
          a = Math.min(a, dim < 1 ? 0.08 : EDGE_ALPHA);
          if (a <= 0.012) continue;
          ctx.globalAlpha = a;
          // Snapped to the cell grid. A 0 or 1 stays on that cell; it does not
          // depend on the clock. A 613 token falls with the head.
          const ch = glyphAt(col.seed, wrapped, i, li);
          ctx.fillText(ch, col.x, y);
        }
      }
    });
    ctx.globalAlpha = 1;
  }
}
