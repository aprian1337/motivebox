import type { StyleTokens } from "@motivebox/contracts";
import { CustomSceneError } from "./sandbox.js";

/**
 * Draws what a custom scene asked for. The list comes out of the sandbox, so every value is read as
 * if it were hostile: a wrong one becomes a harmless one, and the counts have a ceiling.
 */

const MAX_NODES = 4000;
const MAX_DEPTH = 12;
const MAX_NUMBERS = 60_000;
const MAX_PATH_CHARS = 60_000;
const FAR = 20_000;

type Raw = Record<string, unknown>;

/** Where something ended up on the canvas, in canvas units. */
export interface PaintedBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface PaintedText extends PaintedBox {
  words: string;
  size: number;
  color: string;
  alpha: number;
  name?: string;
}

export interface Painted {
  texts: PaintedText[];
  /** Things with a name, the front ones last. */
  named: Array<PaintedBox & { name: string }>;
  nodes: number;
}

export interface PaintOptions {
  style: StyleTokens;
  /** Leaves type out, to see what is behind it. */
  withoutText?: boolean;
}

const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const BLENDS: ReadonlySet<string> = new Set([
  "screen",
  "multiply",
  "overlay",
  "lighter",
  "soft-light",
  "destination-out",
]);

const num = (value: unknown, otherwise = 0): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(FAR, Math.max(-FAR, value))
    : otherwise;
const within = (value: unknown, otherwise: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, num(value, otherwise)));
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const nums = (value: unknown, length: number) =>
  Array.from({ length }, (_, i) => num(list(value)[i]));
const isRaw = (value: unknown): value is Raw => typeof value === "object" && value !== null;

export function paintScene(
  ctx: CanvasRenderingContext2D,
  shapes: unknown,
  { style, withoutText = false }: PaintOptions
): Painted {
  const painted: Painted = { texts: [], named: [], nodes: 0 };
  const names: Record<string, string> = {
    bg: style.surface_color,
    ink: style.text_primary,
    accent: style.brand_accent,
    highlight: style.highlight_accent,
  };
  const base = ctx.getTransform().inverse();
  let numbers = 0;

  const color = (value: unknown): string | null => {
    if (typeof value !== "string") return null;
    return names[value] ?? (COLOR.test(value) ? value : null);
  };

  const paintOf = (value: unknown): string | CanvasGradient | null => {
    if (!isRaw(value)) return color(value);
    const stops = list(value.colors).slice(0, 12);
    let gradient: CanvasGradient;
    if (value.linear) {
      const [x1, y1, x2, y2] = nums(value.linear, 4);
      gradient = ctx.createLinearGradient(x1, y1, x2, y2);
    } else if (value.radial) {
      const [x, y, r] = nums(value.radial, 3);
      gradient = ctx.createRadialGradient(x, y, 0, x, y, Math.max(0.01, r));
    } else {
      return null;
    }
    stops.forEach((stop, i) => {
      const [at, given] = Array.isArray(stop) ? stop : [i / Math.max(1, stops.length - 1), stop];
      gradient.addColorStop(within(at, 0, 0, 1), color(given) ?? "#00000000");
    });
    return gradient;
  };

  /** From the units a shape is drawn in to canvas units. */
  const boxOf = (left: number, top: number, right: number, bottom: number): PaintedBox => {
    const now = base.multiply(ctx.getTransform());
    const corners = [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
    ].map(([x, y]) => ({
      x: now.a * x + now.c * y + now.e,
      y: now.b * x + now.d * y + now.f,
    }));
    return {
      left: Math.min(...corners.map((c) => c.x)),
      top: Math.min(...corners.map((c) => c.y)),
      right: Math.max(...corners.map((c) => c.x)),
      bottom: Math.max(...corners.map((c) => c.y)),
    };
  };

  const remember = (node: Raw, box: PaintedBox) => {
    if (typeof node.name === "string" && node.name) {
      painted.named.push({ ...box, name: node.name.slice(0, 60) });
    }
  };

  const finish = (node: Raw, shape: Path2D, length: () => number, open = false) => {
    const fill = paintOf(node.fill);
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill(shape);
    }
    const stroke = paintOf(node.stroke) ?? (open && !fill ? names.ink : null);
    const width = within(node.width, 4, 0, 2000);
    if (!stroke || width === 0) return;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineCap = node.cap === "butt" ? "butt" : "round";
    ctx.lineJoin = node.join === "miter" ? "miter" : "round";
    const trim = within(node.trim, 1, 0, 1);
    if (trim === 0) return;
    const dash = Array.isArray(node.dash)
      ? nums(node.dash, Math.min(6, node.dash.length)).map((n) => Math.max(0.5, n))
      : [];
    if (trim < 1) {
      const full = length();
      ctx.setLineDash([...dashesUpTo(full * trim, dash), full + width]);
    } else if (dash.length > 0) {
      ctx.setLineDash(dash);
      ctx.lineDashOffset = num(node.offset);
    }
    ctx.stroke(shape);
    ctx.setLineDash([]);
  };

  const writeText = (node: Raw) => {
    const words = String(node.words ?? "").slice(0, 400);
    if (!words.trim()) return;
    const face = node.font === "body" ? style.font_body : style.font_display;
    const weight = Math.round(within(node.weight, 600, 300, 800));
    const max = node.max === undefined ? Number.POSITIVE_INFINITY : Math.max(1, num(node.max, 1));
    const most = within(node.lines, 20, 1, 20);
    let size = within(node.size, 64, 4, 1200);
    const smallest = size * 0.55;
    let rows: string[] = [];
    for (;;) {
      ctx.font = `${weight} ${size}px ${face}`;
      if ("letterSpacing" in ctx)
        ctx.letterSpacing = size >= 40 ? `${(-0.02 * size).toFixed(2)}px` : "0px";
      rows = wrap(ctx, words, max);
      const fits =
        rows.length <= most && rows.every((row) => ctx.measureText(row).width <= max + 1);
      if (fits || size <= smallest) break;
      size = Math.max(smallest, size * 0.94);
    }
    const leading = size * within(node.leading, 1.12, 0.8, 3);
    const [x, y] = nums(node.at, 2);
    const height = size * 0.74 + leading * (rows.length - 1);
    const top = node.valign === "top" ? y : node.valign === "bottom" ? y - height : y - height / 2;
    const widths = rows.map((row) => ctx.measureText(row).width);
    const align = node.align === "center" ? 0.5 : node.align === "right" ? 1 : 0;
    const widest = Math.max(...widths);
    const box = boxOf(x - widest * align, top, x + widest * (1 - align), top + height);
    remember(node, box);
    const fill = paintOf(node.fill) ?? names.ink;
    const alpha = ctx.globalAlpha;
    const reveal = within(node.reveal, 1, 0, 1);
    painted.texts.push({
      ...box,
      words,
      size: size * Math.hypot(ctx.getTransform().a * base.a, ctx.getTransform().b * base.d),
      color: typeof fill === "string" ? fill : names.ink,
      alpha: alpha * reveal,
      name: typeof node.name === "string" ? node.name.slice(0, 60) : undefined,
    });
    if (withoutText) return;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = fill;
    const stroke = paintOf(node.stroke);
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = within(node.width, 4, 0, 200);
      ctx.lineJoin = "round";
    }
    const draw = (part: string, px: number, py: number) => {
      if (stroke) ctx.strokeText(part, px, py);
      ctx.fillText(part, px, py);
    };
    const count = rows.reduce((sum, row) => sum + row.split(" ").length, 0);
    let index = 0;
    rows.forEach((row, i) => {
      const baseline = top + size * 0.74 + leading * i;
      const left = x - widths[i] * align;
      if (reveal >= 1) {
        draw(row, left, baseline);
        return;
      }
      // Word by word, each one rising into its place.
      let before = "";
      for (const word of row.split(" ")) {
        const k = Math.min(1, Math.max(0, (reveal * (count + 2) - index) / 3));
        index += 1;
        if (k > 0) {
          ctx.globalAlpha = alpha * k;
          draw(word, left + ctx.measureText(before).width, baseline + (1 - k) ** 2 * size * 0.35);
        }
        before += `${word} `;
      }
      ctx.globalAlpha = alpha;
    });
  };

  const visit = (value: unknown, depth: number) => {
    if (Array.isArray(value)) {
      if (depth > MAX_DEPTH) throw new CustomSceneError("the shapes are nested too deeply");
      for (const each of value) visit(each, depth + 1);
      return;
    }
    if (!isRaw(value)) return;
    if (++painted.nodes > MAX_NODES) {
      throw new CustomSceneError(`more than ${MAX_NODES} shapes at once, use dots() for particles`);
    }
    if (depth > MAX_DEPTH) throw new CustomSceneError("the shapes are nested too deeply");
    const node = value;
    ctx.save();
    try {
      ctx.globalAlpha *= within(node.alpha, 1, 0, 1);
      if (ctx.globalAlpha <= 0) return;
      if (typeof node.blend === "string" && BLENDS.has(node.blend)) {
        ctx.globalCompositeOperation = node.blend as GlobalCompositeOperation;
      }
      if (isRaw(node.glow)) {
        ctx.shadowColor = color(node.glow.color) ?? names.accent;
        // Shadows ignore the scale of the canvas.
        const { a, b } = ctx.getTransform();
        ctx.shadowBlur = within(node.glow.size, 30, 0, 300) * Math.hypot(a, b);
      }
      place(ctx, node);
      drawNode(node, depth);
    } finally {
      ctx.restore();
    }
  };

  const drawNode = (node: Raw, depth: number) => {
    switch (node.k) {
      case "group": {
        if (Array.isArray(node.clip)) {
          const [x, y, w, h, r] = nums(node.clip, 5);
          ctx.beginPath();
          ctx.roundRect(x, y, Math.max(0, w), Math.max(0, h), Math.max(0, r));
          ctx.clip();
        }
        const first = painted.texts.length;
        const inside = painted.named.length;
        for (const child of list(node.children)) visit(child, depth + 1);
        const boxes = [...painted.texts.slice(first), ...painted.named.slice(inside)];
        if (typeof node.name === "string" && boxes.length > 0) {
          remember(node, {
            left: Math.min(...boxes.map((b) => b.left)),
            top: Math.min(...boxes.map((b) => b.top)),
            right: Math.max(...boxes.map((b) => b.right)),
            bottom: Math.max(...boxes.map((b) => b.bottom)),
          });
        }
        return;
      }
      case "rect": {
        const [x, y, w, h] = nums(node.at, 4);
        const shape = new Path2D();
        shape.roundRect(x, y, w, h, within(node.r, 0, 0, Math.abs(Math.min(w, h)) / 2));
        remember(node, boxOf(x, y, x + w, y + h));
        finish(node, shape, () => 2 * (Math.abs(w) + Math.abs(h)));
        return;
      }
      case "ellipse": {
        const [x, y, rx, ry] = nums(node.at, 4).map((n, i) => (i > 1 ? Math.abs(n) : n));
        const shape = new Path2D();
        shape.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
        remember(node, boxOf(x - rx, y - ry, x + rx, y + ry));
        finish(node, shape, () => Math.PI * 2 * Math.sqrt((rx * rx + ry * ry) / 2));
        return;
      }
      case "arc": {
        const [x, y, radius, from, to] = nums(node.at, 5);
        const r = Math.abs(radius);
        const shape = new Path2D();
        shape.arc(x, y, r, from, to, to < from);
        remember(node, boxOf(x - r, y - r, x + r, y + r));
        finish(node, shape, () => r * Math.abs(to - from), true);
        return;
      }
      case "poly": {
        const points = list(node.points).map((n) => num(n));
        numbers += points.length;
        if (numbers > MAX_NUMBERS) throw new CustomSceneError("too many points at once");
        const shape = new Path2D();
        let length = 0;
        for (let i = 0; i + 1 < points.length; i += 2) {
          if (i === 0) shape.moveTo(points[0], points[1]);
          else {
            shape.lineTo(points[i], points[i + 1]);
            length += Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
          }
        }
        if (node.closed) shape.closePath();
        const xs = points.filter((_, i) => i % 2 === 0);
        const ys = points.filter((_, i) => i % 2 === 1);
        if (node.name && ys.length > 0) {
          const box = [xs, ys].map((all) =>
            all.reduce(([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)], [FAR, -FAR])
          );
          remember(node, boxOf(box[0][0], box[1][0], box[0][1], box[1][1]));
        }
        finish(node, shape, () => length, !node.closed);
        return;
      }
      case "path": {
        const d = String(node.d ?? "");
        numbers += d.length / 6;
        if (d.length > MAX_PATH_CHARS || numbers > MAX_NUMBERS) {
          throw new CustomSceneError("a path is too long");
        }
        if (node.name && pathShape(d).length > 0) remember(node, boxOf(...pathShape(d).box));
        finish(node, new Path2D(d), () => pathShape(d).length, !node.fill);
        return;
      }
      case "dots": {
        const points = list(node.points);
        numbers += points.length;
        if (numbers > MAX_NUMBERS) throw new CustomSceneError("too many dots at once");
        ctx.fillStyle = paintOf(node.fill) ?? names.ink;
        ctx.beginPath();
        for (let i = 0; i + 2 < points.length; i += 3) {
          const [x, y, r] = [num(points[i]), num(points[i + 1]), Math.abs(num(points[i + 2]))];
          ctx.moveTo(x + r, y);
          ctx.arc(x, y, r, 0, Math.PI * 2);
        }
        ctx.fill();
        return;
      }
      case "text":
        writeText(node);
    }
  };

  visit(shapes, 0);
  return painted;
}

/** Moves, turns and scales around the point `x, y`. For text and shapes that is an offset. */
function place(ctx: CanvasRenderingContext2D, node: Raw): void {
  const [ox, oy] = node.around ? nums(node.around, 2) : [0, 0];
  const x = num(node.x);
  const y = num(node.y);
  const angle = (num(node.rotate) * Math.PI) / 180;
  const sx = num(node.sx, 1) * num(node.scale, 1);
  const sy = num(node.sy, 1) * num(node.scale, 1);
  if (x || y || ox || oy) ctx.translate(x + ox, y + oy);
  if (angle) ctx.rotate(angle);
  if (sx !== 1 || sy !== 1) ctx.scale(sx || 0.0001, sy || 0.0001);
  if (ox || oy) ctx.translate(-ox, -oy);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const rows: string[] = [];
  for (const part of text.split("\n")) {
    let row = "";
    for (const word of part.split(/\s+/).filter(Boolean)) {
      const longer = row ? `${row} ${word}` : word;
      if (row && ctx.measureText(longer).width > max) {
        rows.push(row);
        row = word;
      } else {
        row = longer;
      }
    }
    if (row) rows.push(row);
  }
  return rows;
}

interface PathShape {
  length: number;
  /** Around the outline, in the units of the path. */
  box: [number, number, number, number];
}

const OUTLINE_POINTS = 32;
const shapes = new Map<string, PathShape>();

function pathShape(d: string): PathShape {
  const known = shapes.get(d);
  if (known) return known;
  const element = document.createElementNS("http://www.w3.org/2000/svg", "path");
  element.setAttribute("d", d);
  const shape: PathShape = { length: 0, box: [0, 0, 0, 0] };
  try {
    shape.length = element.getTotalLength();
    // An element outside the page has no bounding box, but its outline can be walked.
    const points = Array.from({ length: OUTLINE_POINTS + 1 }, (_, i) =>
      element.getPointAtLength((shape.length * i) / OUTLINE_POINTS)
    );
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    shape.box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  } catch {
    // A path that cannot be read draws nothing either.
  }
  if (shapes.size > 500) shapes.clear();
  shapes.set(d, shape);
  return shape;
}

/** The dashes of a line that is drawn up to a point: lengths of ink and gap that end with ink. */
function dashesUpTo(end: number, dash: number[]): number[] {
  const made: number[] = [];
  let at = 0;
  for (let i = 0; dash.length > 0 && at < end && i < 2000; i += 1) {
    const next = Math.min(dash[i % dash.length], end - at);
    made.push(next);
    at += next;
  }
  if (made.length === 0) return [end];
  // Ends in a gap: no more ink until the end of the line.
  return made.length % 2 === 0 ? [...made, 0] : made;
}
