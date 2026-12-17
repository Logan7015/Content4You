import { describe, expect, it } from "vitest";
import { escapeFilterPath } from "./ffmpeg.js";
import { contactSheetArgs } from "./pipeline/reframe.js";

describe("escapeFilterPath", () => {
  it("escapes a Windows drive colon and uses forward slashes", () => {
    expect(escapeFilterPath("C:\\Users\\me\\AppData\\Local\\Temp\\c4y-abc\\captions.ass")).toBe(
      "C\\:/Users/me/AppData/Local/Temp/c4y-abc/captions.ass",
    );
  });
  it("leaves a POSIX path unchanged", () => {
    expect(escapeFilterPath("/tmp/c4y-abc/captions.ass")).toBe("/tmp/c4y-abc/captions.ass");
  });
});

describe("contactSheetArgs font file", () => {
  it("passes an explicit, escaped font file to drawtext", () => {
    const args = contactSheetArgs({ input: "in.mp4", output: "out.jpg", startSec: 0, endSec: 10, interval: 1, rows: 2, fontFile: "C:/Windows/Fonts/arial.ttf" });
    expect(args[args.indexOf("-vf") + 1]).toContain("drawtext=fontfile='C\\:/Windows/Fonts/arial.ttf':text=");
  });
});
