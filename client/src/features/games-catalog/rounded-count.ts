/**
 * A count in round numbers: whole up to 99, then down to the ten, the hundred or the thousand, so that
 * 40,969 is "40,000+". The plus shows only when something was cut.
 */
export function roundedCount(count: number, formatNumber: (value: number) => string): string {
  const step = count < 100 ? 1 : count < 1_000 ? 10 : count < 10_000 ? 100 : 1_000
  const rounded = Math.floor(count / step) * step
  return `${formatNumber(rounded)}${rounded < count ? '+' : ''}`
}
