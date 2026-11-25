// The old website stores times in Sri Lanka time (Asia/Colombo, UTC+5:30, no daylight saving).
// We do the same so both sites can share one database.

export function colomboStamp(date: Date = new Date()): string {
  // "YYYY-MM-DD HH:mm:ss"
  return date.toLocaleString('sv-SE', { timeZone: 'Asia/Colombo' });
}

export function parseColombo(stamp: string): Date {
  return new Date(stamp.replace(' ', 'T') + '+05:30');
}
