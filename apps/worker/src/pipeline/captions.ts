import type { CaptionStyle, ClipKind } from "@c4y/shared";
import type { TimedWord } from "./timeline.js";

/**
 * Builds an ASS subtitle file for burned-in captions.
 *
 * Words must already be on the output timeline (see mapWordsToOutput).
 * Presets:
 *   bold    (default) 2-3 words at a time, uppercase, thick outline, the word
 *           being spoken pops in the highlight colour. The look people expect
 *           on TikTok and Reels.
 *   clean   short sentence-case lines on a dark box, no per-word highlight.
 *   minimal sentence-case lines with a thin outline.
 * Long-form edits use the clean layout at a smaller size whatever the preset.
 */
export function buildAss(opts: {
  words: TimedWord[];
  width: number;
  height: number;
  kind: ClipKind;
  style: CaptionStyle | null;
}): string | null {
  const { words, width, height, kind } = opts;
  if (!words.length) return null;
  const style = opts.style ?? { preset: "bold", position: "bottom" };
  const preset = kind === "long" ? "clean" : (["bold", "clean", "minimal"].includes(style.preset) ? style.preset : "bold");
  const isShort = kind === "short";

  const primary = assColor(style.primaryColor ?? "#FFFFFF");
  const highlight = assColor(style.highlightColor ?? "#FFD400");
  const font = style.fontFamily ?? "Inter";
  const fontSize = Math.round(height * (isShort ? (preset === "bold" ? 0.05 : 0.04) : 0.045));
  const position = style.position ?? "bottom";
  // ASS numpad alignment: 2 bottom-centre, 5 middle-centre, 8 top-centre.
  const alignment = position === "top" ? 8 : position === "middle" ? 5 : 2;
  // Keep bottom captions above the TikTok/Reels UI on shorts.
  const marginV = Math.round(height * (isShort ? (position === "middle" ? 0 : 0.2) : 0.06));
  const marginH = Math.round(width * 0.08);
  const boxed = preset === "clean";
  const outline = boxed ? Math.round(fontSize * 0.25) : preset === "bold" ? Math.max(3, Math.round(fontSize * 0.08)) : 2;
  const borderStyle = boxed ? 3 : 1;
  const outlineColor = boxed ? "&H60000000" : "&H00000000";

  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,${font},${fontSize},${primary},${primary},${outlineColor},&H80000000,${preset === "minimal" ? 0 : -1},0,0,0,100,100,0,0,${borderStyle},${outline},${preset === "bold" ? 2 : 0},${alignment},${marginH},${marginH},${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const chunks = chunkWords(words, isShort ? (preset === "bold" ? 3 : 5) : 8, isShort ? (preset === "bold" ? 20 : 32) : 48);
  const events: string[] = [];
  chunks.forEach((chunk, ci) => {
    const next = chunks[ci + 1];
    const last = chunk[chunk.length - 1]!;
    // Hold the line a moment after the last word, but never into the next line.
    const chunkEnd = Math.min(last.endSec + 0.4, next ? next[0]!.startSec : last.endSec + 0.4);
    const texts = chunk.map((w) => escapeAss(preset === "bold" ? w.text.toUpperCase() : w.text));

    if (preset !== "bold") {
      events.push(dialogue(chunk[0]!.startSec, chunkEnd, texts.join(" ")));
      return;
    }
    // One event per word: the whole line stays put, the spoken word lights up.
    chunk.forEach((w, wi) => {
      const start = w.startSec;
      const end = wi < chunk.length - 1 ? chunk[wi + 1]!.startSec : chunkEnd;
      if (end - start < 0.02) return;
      const line = texts
        .map((t, ti) => (ti === wi ? `{\\c${highlight}\\fscx108\\fscy108}${t}{\\c${primary}\\fscx100\\fscy100}` : t))
        .join(" ");
      events.push(dialogue(start, end, line));
    });
  });

  return [...header, ...events, ""].join("\n");
}

/** Groups words into caption lines, breaking on sentence ends, pauses and length. */
export function chunkWords(words: TimedWord[], maxWords: number, maxChars: number): TimedWord[][] {
  const chunks: TimedWord[][] = [];
  let cur: TimedWord[] = [];
  let chars = 0;
  for (const w of words) {
    const prev = cur[cur.length - 1];
    const tooLong = cur.length >= maxWords || chars + w.text.length + 1 > maxChars;
    const pause = prev && w.startSec - prev.endSec > 0.6;
    if (cur.length && (tooLong || pause)) {
      chunks.push(cur);
      cur = [];
      chars = 0;
    }
    cur.push(w);
    chars += w.text.length + 1;
    if (/[.?!,;:]["')\]]?$/.test(w.text)) {
      chunks.push(cur);
      cur = [];
      chars = 0;
    }
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

const dialogue = (start: number, end: number, text: string) =>
  `Dialogue: 0,${assTime(start)},${assTime(end)},Default,,0,0,0,,${text}`;

/** Seconds to ASS time H:MM:SS.cc */
export function assTime(sec: number) {
  const cs = Math.max(0, Math.round(sec * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
}

/** "#RRGGBB" to ASS "&H00BBGGRR". Falls back to white for anything else. */
export function assColor(hex: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return "&H00FFFFFF";
  return `&H00${m[3]}${m[2]}${m[1]}`.toUpperCase();
}

// ASS has no escape for "\\" or braces in text (they start override tags), so drop them.
const escapeAss = (t: string) => t.replace(/[\\{}]/g, "").replace(/\n/g, " ");
