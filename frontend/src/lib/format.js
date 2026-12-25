const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function timeAgo(date, now = Date.now()) {
  const elapsed = now - new Date(date).getTime();
  if (elapsed < MINUTE) return "just now";
  if (elapsed < HOUR) return relative.format(-Math.floor(elapsed / MINUTE), "minute");
  if (elapsed < DAY) return relative.format(-Math.floor(elapsed / HOUR), "hour");
  if (elapsed < 14 * DAY) return relative.format(-Math.floor(elapsed / DAY), "day");
  return shortDate(date);
}

export const shortDate = (date) =>
  new Date(date).toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" });

export const dateTime = (date) =>
  new Date(date).toLocaleString("en", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function duration(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const pad = (value) => String(value).padStart(2, "0");
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${pad(minutes)}m`;
  return `${minutes}m ${pad(total % 60)}s`;
}

export function hoursText(hours) {
  if (hours === null || hours === undefined) return "–";
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  if (hours < 48) return `${hours} h`;
  return `${Math.round((hours / 24) * 10) / 10} days`;
}

export const number = (value) => new Intl.NumberFormat("en").format(value);

export const plural = (count, one, many = `${one}s`) => `${number(count)} ${count === 1 ? one : many}`;

export const initials = (name = "") =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => [...part][0].toUpperCase())
    .join("");
