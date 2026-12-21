/**
 * Lays the headline, supporting line, button and logo over the background
 * picture. Text is drawn by us (SVG rendered by sharp), never by the image
 * model, so it is always spelled right and in the brand's colours.
 */
import sharp, { type OverlayOptions } from "sharp";
import { AD_FORMAT_SIZES, type AdFormat } from "@c4y/shared";

export interface ComposeInput {
  format: AdFormat;
  /** Picture from the image model. Null = plain gradient in the brand colours. */
  background: Buffer | null;
  headline: string;
  body: string;
  callToAction: string;
  /** Button colour, hex. */
  primaryColor?: string;
  /** Second gradient colour when there is no picture, hex. */
  secondaryColor?: string;
  logo?: Buffer | null;
}

const FONT = "Inter, 'Helvetica Neue', Arial, sans-serif";
const DEFAULT_PRIMARY = "#6D5BFF";
const DEFAULT_SECONDARY = "#1B1640";

/** Space kept clear at the bottom, where each platform draws its own buttons and captions. */
const BOTTOM_SAFE: Record<AdFormat, number> = { square: 80, portrait: 110, story: 300 };
const SIDE_PAD = 80;

export async function composeAd(input: ComposeInput): Promise<Buffer> {
  const { width: W, height: H } = AD_FORMAT_SIZES[input.format];
  const primary = validHex(input.primaryColor) ?? DEFAULT_PRIMARY;
  const secondary = validHex(input.secondaryColor) ?? DEFAULT_SECONDARY;

  const base = input.background
    ? sharp(input.background).resize(W, H, { fit: "cover", position: "attention" })
    : sharp(Buffer.from(gradientSvg(W, H, primary, secondary)));

  const layers: OverlayOptions[] = [{ input: Buffer.from(textSvg(input, W, H, primary, !!input.background)), top: 0, left: 0 }];

  if (input.logo) {
    try {
      const logoW = Math.round(W * 0.2);
      const logo = await sharp(input.logo).resize({ width: logoW, height: Math.round(H * 0.08), fit: "inside" }).png().toBuffer();
      layers.push({ input: logo, top: 64, left: SIDE_PAD - 16 });
    } catch {
      // A broken logo file shouldn't fail the ad.
    }
  }

  return base.composite(layers).png().toBuffer();
}

export function layoutFor(format: AdFormat) {
  const { width: W } = AD_FORMAT_SIZES[format];
  const maxWidth = W - SIDE_PAD * 2;
  return {
    maxWidth,
    headline: { size: format === "square" ? 84 : 92, minSize: 56, maxLines: 3 },
    body: { size: 40, minSize: 32, maxLines: 3 },
    cta: { size: 38, height: 96, padX: 52 },
  };
}

/** The text layer: dark scrim for legibility, headline, body line and a pill button. */
export function textSvg(input: ComposeInput, W: number, H: number, primary: string, hasPhoto: boolean): string {
  const L = layoutFor(input.format);
  const head = fitText(input.headline, L.maxWidth, L.headline.size, L.headline.minSize, L.headline.maxLines, 0.6);
  const body = input.body ? fitText(input.body, L.maxWidth, L.body.size, L.body.minSize, L.body.maxLines, 0.52) : null;

  const ctaText = input.callToAction.trim();
  const ctaW = ctaText ? Math.min(L.maxWidth, Math.round(textWidth(ctaText, L.cta.size, 0.6) + L.cta.padX * 2)) : 0;
  const ctaH = ctaText ? L.cta.height : 0;

  // Stack from the bottom up.
  let y = H - BOTTOM_SAFE[input.format];
  const ctaTop = y - ctaH;
  y = ctaTop - (ctaText ? 44 : 0);
  const bodyLineH = body ? Math.round(body.size * 1.3) : 0;
  const bodyTop = body ? y - bodyLineH * body.lines.length : y;
  y = bodyTop - (body ? 24 : 0);
  const headLineH = Math.round(head.size * 1.12);
  const headTop = y - headLineH * head.lines.length;

  const scrimTop = Math.max(0, headTop - H * 0.22);
  const scrimOpacity = hasPhoto ? 0.82 : 0.35;

  const tspans = (lines: string[], x: number, top: number, lineH: number, size: number) =>
    lines.map((line, i) => `<text x="${x}" y="${top + lineH * i + size * 0.88}">${escapeXml(line)}</text>`).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity="0"/>
      <stop offset="0.45" stop-color="#000" stop-opacity="${(scrimOpacity * 0.7).toFixed(2)}"/>
      <stop offset="1" stop-color="#000" stop-opacity="${scrimOpacity}"/>
    </linearGradient>
  </defs>
  <rect x="0" y="${scrimTop}" width="${W}" height="${H - scrimTop}" fill="url(#scrim)"/>
  <g font-family="${FONT}" font-weight="800" font-size="${head.size}" fill="#FFFFFF" letter-spacing="-1">${tspans(head.lines, SIDE_PAD, headTop, headLineH, head.size)}</g>
  ${body ? `<g font-family="${FONT}" font-weight="500" font-size="${body.size}" fill="#FFFFFF" fill-opacity="0.92">${tspans(body.lines, SIDE_PAD, bodyTop, bodyLineH, body.size)}</g>` : ""}
  ${
    ctaText
      ? `<rect x="${SIDE_PAD}" y="${ctaTop}" width="${ctaW}" height="${ctaH}" rx="${ctaH / 2}" fill="${primary}"/>
  <text x="${SIDE_PAD + ctaW / 2}" y="${ctaTop + ctaH / 2 + L.cta.size * 0.36}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="${L.cta.size}" fill="${readableOn(primary)}">${escapeXml(ctaText)}</text>`
      : ""
  }
</svg>`;
}

function gradientSvg(W: number, H: number, a: string, b: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <circle cx="${W * 0.85}" cy="${H * 0.18}" r="${W * 0.38}" fill="#FFFFFF" fill-opacity="0.08"/>
  <circle cx="${W * 0.1}" cy="${H * 0.45}" r="${W * 0.22}" fill="#FFFFFF" fill-opacity="0.05"/>
</svg>`;
}

/** Rough rendered width of `text` at `size`px; `em` is the average glyph width for the weight. */
export function textWidth(text: string, size: number, em: number): number {
  let units = 0;
  for (const ch of text) {
    if (/[iljtf.,'!:;|]/.test(ch)) units += 0.55;
    else if (/[mwMW@]/.test(ch)) units += 1.45;
    else if (/[A-Z0-9]/.test(ch)) units += 1.15;
    else if (ch === " ") units += 0.5;
    else units += 1;
  }
  return units * size * em;
}

/** Greedy word wrap. A word longer than the line is kept whole on its own line. */
export function wrapText(text: string, maxWidth: number, size: number, em: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && textWidth(next, size, em) > maxWidth) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Largest font size (stepping down from `size` to `minSize`) at which the text
 * wraps into at most `maxLines` lines that all fit. At the minimum size, extra
 * lines are dropped and the last line ends with an ellipsis.
 */
export function fitText(text: string, maxWidth: number, size: number, minSize: number, maxLines: number, em: number) {
  for (let s = size; s >= minSize; s -= 4) {
    const lines = wrapText(text, maxWidth, s, em);
    if (lines.length <= maxLines && lines.every((l) => textWidth(l, s, em) <= maxWidth)) return { size: s, lines };
  }
  const lines = wrapText(text, maxWidth, minSize, em);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1]!.replace(/[\s,.;:]+$/, "")}…`;
    return { size: minSize, lines: kept };
  }
  return { size: minSize, lines };
}

export function escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

export function validHex(hex: string | undefined | null): string | null {
  return hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : null;
}

/** Black or white, whichever reads better on `hex` (WCAG relative luminance). */
export function readableOn(hex: string): "#000000" | "#FFFFFF" {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? "#000000" : "#FFFFFF";
}
