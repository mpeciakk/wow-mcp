const COPPER_PER_SILVER = 100;
const COPPER_PER_GOLD = 10_000;
const MINUTES_SHOWN_BELOW = 120;
const HOURS_SHOWN_BELOW = 48;

export function formatMoney(copper: number): string {
  const amount = Math.round(Math.abs(copper));
  const parts = [
    [Math.floor(amount / COPPER_PER_GOLD), "g"],
    [Math.floor(amount / COPPER_PER_SILVER) % 100, "s"],
    [amount % COPPER_PER_SILVER, "c"],
  ] as const;
  const shown = parts.filter(([n]) => n > 0).map(([n, unit]) => `${n}${unit}`);
  if (shown.length === 0) return "0c";
  return (copper < 0 ? "-" : "") + shown.join(" ");
}

export function formatTime(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatAge(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  if (minutes < MINUTES_SHOWN_BELOW) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < HOURS_SHOWN_BELOW) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} days ago`;
}
