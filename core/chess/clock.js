

/** Minutes each side gets when `times` is left out. */
export const DEFAULT_MINUTES = 5;
export const MAX_MINUTES = 180;
/** Choices offered on the home page; null plays without a clock. */
export const TIME_CHOICES = [1, 3, 5, 10, null];

/**
 * Reads the `times` value of a create-game call: minutes per side, `none` for no
 * clock, 5 minutes when left out. Returns "invalid" for anything else.
 */
export function parseTimes(raw ) {
  const v = (raw ?? "").trim().toLowerCase();
  if (!v) return DEFAULT_MINUTES;
  if (v === "none") return null;
  if (!/^\d+(\.\d+)?$/.test(v)) return "invalid";
  const n = Number(v);
  if (!(n > 0) || n > MAX_MINUTES) return "invalid";
  return n;
}

export function newClock(minutes ) {
  if (minutes === null) return null;
  const ms = Math.round(minutes * 60_000);
  return { initialMs: ms, whiteMs: ms, blackMs: ms, runningSince: null };
}

/** Side to move after `plies` moves. */
export function turnAfter(plies ) {
  return plies % 2 === 0 ? "w" : "b";
}

/** Time a side has left at `nowMs`; only the side to move loses time, and only once the clock runs. */
export function remainingMs(clock , color , turn , nowMs ) {
  const base = color === "w" ? clock.whiteMs : clock.blackMs;
  if (!clock.runningSince || turn !== color) return Math.max(0, base);
  return Math.max(0, base - (nowMs - Date.parse(clock.runningSince)));
}

/** "4:07" style reading; whole hours show as "1:04:07". */
export function formatClock(ms ) {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

export function timeLabel(minutes ) {
  return minutes === null ? "Tanpa waktu" : `${minutes} menit`;
}
