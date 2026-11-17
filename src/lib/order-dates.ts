/** Filter timestamps independently of locale-formatted display labels. */
export function orderWithinDays(createdAt: string, days: number, now: number): boolean {
  const timestamp = Date.parse(createdAt);
  return Number.isFinite(timestamp) && timestamp <= now
    && (days === Infinity || now - timestamp <= days * 86_400_000);
}
