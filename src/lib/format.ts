const compact = new Intl.NumberFormat("en", { notation: "compact" });
const whole = new Intl.NumberFormat("en");

/** 152838263 becomes "153M views". */
export function formatViews(count: number): string {
  return `${compact.format(count)} ${count === 1 ? "view" : "views"}`;
}

/** 1860 becomes "1,860 concerts". */
export function formatConcerts(count: number): string {
  return `${whole.format(count)} ${count === 1 ? "concert" : "concerts"}`;
}

/** 958 becomes "15:58". */
export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
}
