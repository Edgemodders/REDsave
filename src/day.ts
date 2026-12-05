// A day as the player's own clock reads it, YYYY-MM-DD. toISOString() gives the UTC day, which is
// a day off in the evening west of Greenwich and in the morning east of it: a save made on the 9th
// at 9 pm in New York read as the 10th.
export function localDay(time: number | Date = Date.now()): string {
  const d = time instanceof Date ? time : new Date(time);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}
