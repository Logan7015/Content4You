import type { ScheduledPost } from "@c4y/shared";

/** Date -> value for <input type="datetime-local"> in the browser's time zone. */
export function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The next full hour at least 15 minutes from now. */
export function nextSlot(now = new Date()): Date {
  const d = new Date(now.getTime() + 15 * 60_000);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

/** Good default posting times: tomorrow morning, lunch and evening, local time. */
export function suggestedTimes(now = new Date()): { label: string; date: Date }[] {
  const at = (dayOffset: number, hour: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  return [
    { label: "Tomorrow 9 AM", date: at(1, 9) },
    { label: "Tomorrow 12 PM", date: at(1, 12) },
    { label: "Tomorrow 6 PM", date: at(1, 18) },
  ];
}

/** Monday 00:00 of the week containing `d`, local time. */
export function startOfWeek(d: Date): Date {
  const s = new Date(d);
  s.setHours(0, 0, 0, 0);
  const day = (s.getDay() + 6) % 7; // Monday = 0
  s.setDate(s.getDate() - day);
  return s;
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Posts that fall on each of the 7 days starting at `weekStart`, sorted by time. */
export function groupByDay(posts: ScheduledPost[], weekStart: Date): ScheduledPost[][] {
  const days: ScheduledPost[][] = Array.from({ length: 7 }, () => []);
  for (const p of posts) {
    const t = new Date(p.scheduledFor);
    for (let i = 0; i < 7; i++) {
      if (sameDay(t, addDays(weekStart, i))) days[i]!.push(p);
    }
  }
  for (const d of days) d.sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
  return days;
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
