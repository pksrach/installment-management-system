export function formatDecimal(value: number) {
  const roundedValue = Number(value.toFixed(2))
  return Number.isInteger(roundedValue)
    ? String(roundedValue)
    : roundedValue.toFixed(2)
}
