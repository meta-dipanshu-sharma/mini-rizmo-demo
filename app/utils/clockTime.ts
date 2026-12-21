/**
 * "2026-12-22T06:15:00+01:00" -> "06:15".
 * Timestamps already carry Berlin local time, so this never depends on the viewer's time zone.
 */
export const clockTime = (iso: string) => iso.slice(11, 16)
