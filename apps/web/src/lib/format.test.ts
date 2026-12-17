import { describe, expect, it } from "vitest";
import { formatBytes, formatDuration, formatTimecode, parseTimecode, pipelineStepIndex } from "./format";

describe("formatDuration", () => {
  it("formats minutes and hours", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(75)).toBe("1:15");
    expect(formatDuration(3725)).toBe("1:02:05");
    expect(formatDuration(59.9)).toBe("0:59");
  });
});

describe("timecodes", () => {
  it("formats with tenths", () => {
    expect(formatTimecode(75.25)).toBe("1:15.2");
    expect(formatTimecode(12)).toBe("0:12.0");
  });

  it("parses what it formats", () => {
    for (const t of [0, 12.3, 75.2, 3725.5]) expect(parseTimecode(formatTimecode(t))).toBeCloseTo(t, 1);
  });

  it("parses plain seconds and h:mm:ss", () => {
    expect(parseTimecode("90")).toBe(90);
    expect(parseTimecode("1:02:05")).toBe(3725);
  });

  it("rejects junk", () => {
    expect(parseTimecode("")).toBeNull();
    expect(parseTimecode("1:75")).toBeNull();
    expect(parseTimecode("abc")).toBeNull();
    expect(parseTimecode("1.5:20")).toBeNull();
    expect(parseTimecode("1:2:3:4")).toBeNull();
  });
});

describe("formatBytes", () => {
  it("picks a sensible unit", () => {
    expect(formatBytes(500)).toBe("500 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(5 * 1024 ** 3)).toBe("5.0 GB");
    expect(formatBytes(250 * 1024 ** 2)).toBe("250 MB");
  });
});

describe("pipelineStepIndex", () => {
  it("tracks progress through processing", () => {
    expect(pipelineStepIndex("awaiting_upload")).toBe(-1);
    expect(pipelineStepIndex("uploaded")).toBe(0);
    expect(pipelineStepIndex("rendering")).toBe(3);
    expect(pipelineStepIndex("ready")).toBe(4);
  });
});
