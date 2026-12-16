import { addDays, todayIn } from "@/lib/time";

/** Day names for free times: "Today", "Tomorrow", then the weekday and date, in the page's language. */
export function dayLabeller(locale: "ar" | "en", timeZone: string, words: { today: string; tomorrow: string }, now = Date.now()) {
  const tag = locale === "ar" ? "ar-SY-u-nu-latn" : "en-GB";
  const today = todayIn(timeZone, now);
  const tomorrow = addDays(today, 1);
  const weekday = new Intl.DateTimeFormat(tag, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return (date: string) => (date === today ? words.today : date === tomorrow ? words.tomorrow : weekday.format(new Date(`${date}T12:00:00Z`)));
}
