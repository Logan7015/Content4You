import { describe, expect, it } from "vitest";
import type { ScheduledPost } from "@c4y/shared";
import { addDays, groupByDay, nextSlot, startOfWeek, toLocalInputValue } from "./schedule";

const post = (id: string, scheduledFor: Date): ScheduledPost => ({
  id,
  clipId: "c",
  socialAccountId: "a",
  platform: "tiktok",
  status: "scheduled",
  caption: "",
  scheduledFor: scheduledFor.toISOString(),
  publishedUrl: null,
  error: null,
});

describe("schedule helpers", () => {
  it("starts weeks on Monday", () => {
    const wed = new Date(2026, 11, 16, 15, 30); // Wed 16 Dec 2026
    const mon = startOfWeek(wed);
    expect(mon.getDay()).toBe(1);
    expect(mon.getDate()).toBe(14);
    expect(mon.getHours()).toBe(0);
    expect(startOfWeek(new Date(2026, 11, 20)).getDate()).toBe(14); // Sunday belongs to the same week
  });

  it("rounds the next slot up to a full hour at least 15 min away", () => {
    expect(nextSlot(new Date(2026, 0, 1, 9, 10)).getHours()).toBe(10);
    expect(nextSlot(new Date(2026, 0, 1, 9, 50)).getHours()).toBe(11);
    expect(nextSlot(new Date(2026, 0, 1, 9, 50)).getMinutes()).toBe(0);
  });

  it("formats datetime-local values", () => {
    expect(toLocalInputValue(new Date(2026, 2, 5, 7, 4))).toBe("2026-03-05T07:04");
  });

  it("groups posts by day and sorts them", () => {
    const mon = new Date(2026, 11, 14);
    const days = groupByDay(
      [post("late", new Date(2026, 11, 15, 18)), post("early", new Date(2026, 11, 15, 9)), post("next-week", addDays(mon, 8))],
      mon,
    );
    expect(days[1]!.map((p) => p.id)).toEqual(["early", "late"]);
    expect(days.flat()).toHaveLength(2);
  });
});
