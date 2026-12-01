#!/usr/bin/env node
/**
 * Dark theme generator (presentation only).
 *
 * 1. Rewrites hard-coded colours in the app stylesheets to `var(--dm-<role>-<hex>, <original>)`.
 *    The fallback is the original colour, so light mode renders exactly as before.
 * 2. Writes src/app/design-dark.generated.css, which gives each of those variables a dark value
 *    under `:root[data-theme="dark"]` (screen only, so printing is unaffected).
 *
 * Safe to re-run after CSS changes: values that already use a --dm- variable are left alone.
 * Rules inside @media print, @keyframes and the navy header/navigation are not touched.
 *
 *   node scripts/dark-theme.mjs && npx prettier --write src/app
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postcss from "postcss";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILES = [
  "src/app/globals.css",
  "src/app/prologue-refinement.css",
  "src/app/design-system.css",
  "src/app/all-hands/all-hands.module.css",
  "src/app/hosting/hosting-overview.module.css",
  "src/app/mmm/mmm.module.css",
];
const OUT = "src/app/design-dark.generated.css";

// The header, navigation and sign-in screen are already dark; they keep their colours.
const SKIP_SELECTOR =
  /app-header|primary-nav|app-nav|user-menu|prologue-brand|nav-issue-badge|easter-egg|login|sign-in|auth-shell|presenter/;

// ---------- colour maths (sRGB <-> OKLab/OKLCH) ----------
const NAMED = { white: [255, 255, 255], black: [0, 0, 0] };
const COLOR_RE =
  /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|rgba?\([^)]*\)|\b(?:white|black)\b/g;

function parseColor(text) {
  const lower = text.toLowerCase();
  if (NAMED[lower]) return { rgb: NAMED[lower], a: 1 };
  if (lower.startsWith("#")) {
    let hex = lower.slice(1);
    if (hex.length <= 4) hex = [...hex].map((c) => c + c).join("");
    const n = (i) => parseInt(hex.slice(i, i + 2), 16);
    return { rgb: [n(0), n(2), n(4)], a: hex.length === 8 ? n(6) / 255 : 1 };
  }
  const inner = lower.slice(lower.indexOf("(") + 1, -1);
  const parts = inner.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.some((p) => p.startsWith("var"))) return null;
  const channel = (p) => (p.endsWith("%") ? (parseFloat(p) * 255) / 100 : parseFloat(p));
  const alpha =
    parts[3] === undefined
      ? 1
      : parts[3].endsWith("%")
        ? parseFloat(parts[3]) / 100
        : parseFloat(parts[3]);
  return { rgb: parts.slice(0, 3).map(channel), a: alpha };
}

const toLinear = (c) => {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (c) => {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, v)) * 255);
};
function toOklch([r, g, b]) {
  const [lr, lg, lb] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, B), H: Math.atan2(B, A) };
}
function fromOklch({ L, C, H }) {
  // Reduce chroma until the colour fits in sRGB.
  for (let c = C; c >= 0; c -= 0.005) {
    const A = c * Math.cos(H);
    const B = c * Math.sin(H);
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    const lin = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    if (lin.every((v) => v >= -0.001 && v <= 1.001) || c === 0) return lin.map(fromLinear);
  }
  return [0, 0, 0];
}
const hex = (rgb) => rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------- role mapping ----------
const NEUTRAL = 0.03;
function mapColor(role, { rgb, a }) {
  const { L, C, H } = toOklch(rgb);
  const neutral = C < NEUTRAL;
  let out = null;
  switch (role) {
    case "text":
      if (neutral) out = L >= 0.75 ? null : { L: clamp(0.95 - (L - 0.2) * 0.45, 0.72, 0.95), C, H };
      else out = L >= 0.74 ? null : { L: 0.78, C: Math.min(C, 0.15), H };
      break;
    case "bg":
      if (neutral) out = L >= 0.6 ? { L: 0.2 + (1 - L) * 0.35, C: Math.min(C, 0.012), H } : null;
      else out = L >= 0.85 ? { L: 0.3, C: Math.min(C * 1.2, 0.05), H } : null;
      break;
    case "border":
      if (neutral)
        out = L >= 0.6 ? { L: 0.33 + (1 - L) * 0.4, C: Math.min(C, 0.012), H } : { L: 0.62, C, H };
      else out = L >= 0.85 ? { L: 0.42, C: Math.min(C, 0.06), H } : null;
      break;
    case "shadow":
      // Shadows stay dark; light highlights fade out.
      if (L > 0.8) return { rgb: [255, 255, 255], a: +(a * 0.08).toFixed(3) };
      if (neutral) return { rgb: [0, 0, 0], a: +Math.min(1, a * 2).toFixed(3) };
      return null;
    default:
      return null;
  }
  return out ? { rgb: fromOklch(out), a } : null;
}

function roleFor(prop, colour) {
  const p = prop.toLowerCase();
  if (p.startsWith("--")) {
    if (/text|ink|muted|fg|foreground|label|sub|value|heading/.test(p)) return "text";
    if (/border|line|rule|grid|divider|stroke/.test(p)) return "border";
    if (/bg|background|surface|page|panel|card|track|fill|soft|wash|tint|row|hover/.test(p))
      return "bg";
    return null;
  }
  if (
    p === "color" ||
    p === "caret-color" ||
    p === "-webkit-text-fill-color" ||
    p === "text-decoration-color"
  )
    return "text";
  if (p.startsWith("background")) return "bg";
  if (p.startsWith("border") || p.startsWith("outline") || p === "column-rule-color")
    return "border";
  if (p === "box-shadow" || p === "text-shadow" || p === "filter") return "shadow";
  if (p === "fill") {
    const parsed = parseColor(colour);
    if (!parsed) return null;
    const { L, C } = toOklch(parsed.rgb);
    return C < NEUTRAL && L < 0.6 ? "text" : "bg";
  }
  if (p === "stroke") return "border";
  if (p === "accent-color") return null;
  return null;
}

const varName = (role, { rgb, a }) =>
  `--dm-${role}-${hex(rgb)}${a < 1 ? `-${String(Math.round(a * 100)).padStart(2, "0")}` : ""}`;
const cssColor = ({ rgb, a }) =>
  a < 1 ? `rgb(${rgb.map(Math.round).join(" ")} / ${Math.round(a * 1000) / 10}%)` : `#${hex(rgb)}`;

function insideSkippedAtRule(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (p.type === "atrule" && (/print/.test(p.params) || /keyframes/.test(p.name))) return true;
    if (p.type === "rule" && SKIP_SELECTOR.test(p.selector)) return true;
  }
  return false;
}

// Text that uses a dark brand variable (navy headings, blue links, status colours) gets its own
// light dark-mode value. These variables also paint backgrounds, so they can't be remapped globally.
const TEXT_VARS = {
  navy: "#e6edf5",
  "navy-strong": "#e6edf5",
  "navy-800": "#e6edf5",
  "ds-navy": "#e6edf5",
  "blue-700": "#8db8ff",
  blue: "#8db8ff",
  accent: "#8db8ff",
  "accent-strong": "#a9c8ff",
  "ds-accent": "#8db8ff",
  "ds-accent-hover": "#a9c8ff",
  "mmm-accent": "#8db8ff",
  "ds-series-revenue": "#8db8ff",
  "ds-series-cost": "#f59a6c",
  "ds-series-profit": "#5cc9b8",
  "ds-series-loss": "#ff8f86",
  "ds-bad": "#ff8f86",
  red: "#ff8f86",
  "mmm-overdue": "#ff8f86",
  "ah-overdue": "#ff8f86",
  "ds-warn": "#f5b45f",
  amber: "#f5b45f",
  "ds-good": "#6fd394",
  green: "#6fd394",
  success: "#6fd394",
  "hosting-net": "#5cc9b8",
  "metric-accent": "#c9d4e3",
};
const TEXT_PROPS = new Set(["color", "-webkit-text-fill-color"]);
const VAR_ONLY = /^var\(--([\w-]+)(?:,[^)]*)?\)$/;

// ---------- run ----------
const definitions = new Map();
let rewrites = 0;
for (const file of FILES) {
  const full = path.join(root, file);
  const original = fs.readFileSync(full, "utf8");
  const crlf = original.includes("\r\n");
  const ast = postcss.parse(original.replace(/\r\n/g, "\n"), { from: full });
  ast.walkDecls((decl) => {
    if (insideSkippedAtRule(decl)) return;
    if (
      decl.parent?.type === "rule" &&
      decl.parent.selector.includes(":root") &&
      decl.prop.startsWith("--ds-")
    )
      return;
    if (decl.value.includes("var(--dm-")) {
      // Already rewritten: just collect the definitions.
      for (const m of decl.value.matchAll(/var\((--dm-[\w-]+), ([^)]+\)?)\)/g))
        collect(m[1], decl.prop, m[2]);
      return;
    }
    const wrapped = TEXT_PROPS.has(decl.prop) ? decl.value.match(VAR_ONLY) : null;
    if (wrapped && TEXT_VARS[wrapped[1]]) {
      const name = `--dm-text-v-${wrapped[1]}`;
      definitions.set(name, TEXT_VARS[wrapped[1]]);
      decl.value = `var(${name}, ${decl.value})`;
      rewrites += 1;
      return;
    }
    let changed = false;
    const value = decl.value.replace(COLOR_RE, (match, offset, whole) => {
      if (whole.slice(Math.max(0, offset - 6), offset).includes("--dm-")) return match;
      const role = roleFor(decl.prop, match);
      if (!role) return match;
      const parsed = parseColor(match);
      if (!parsed) return match;
      const dark = mapColor(role, parsed);
      if (!dark) return match;
      const name = varName(role, parsed);
      definitions.set(name, cssColor(dark));
      changed = true;
      rewrites += 1;
      return `var(${name}, ${match})`;
    });
    if (changed) decl.value = value;
  });
  let output = ast.toString();
  if (crlf) output = output.replace(/\n/g, "\r\n");
  if (output !== original) fs.writeFileSync(full, output);
}

function collect(name, prop, original) {
  const brand = name.match(/^--dm-text-v-(.+)$/);
  if (brand) {
    if (TEXT_VARS[brand[1]]) definitions.set(name, TEXT_VARS[brand[1]]);
    return;
  }
  const role = name.split("-")[3];
  const parsed = parseColor(original.trim());
  if (!parsed) return;
  const dark = mapColor(role, parsed);
  if (dark) definitions.set(name, cssColor(dark));
}

const lines = [...definitions.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([n, v]) => `    ${n}: ${v};`);
fs.writeFileSync(
  path.join(root, OUT),
  `/* Generated by scripts/dark-theme.mjs. Do not edit by hand: change the mapping in the script and
   re-run it. Each variable is the dark-mode value for one hard-coded colour in the stylesheets. */
@media screen {
  :root[data-theme="dark"] {
${lines.join("\n")}
  }
}
`,
);
console.log(`Rewrote ${rewrites} colours; ${definitions.size} dark variables written to ${OUT}`);
