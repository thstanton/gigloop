/**
 * Converts the existing H:MM/HH:MM input shape to minutes since midnight,
 * or returns null when it does not match.
 */
export function parseTimeToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
