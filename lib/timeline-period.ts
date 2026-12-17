export function futureTimelineYear(period: string, currentYear = new Date().getFullYear()) {
  const match = period.match(/^\s*(\d{4})(?=$|[\s./–—-])/u);
  const year = match ? Number(match[1]) : NaN;
  return Number.isInteger(year) && year > currentYear ? year : null;
}
