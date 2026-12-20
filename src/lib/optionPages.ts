export function mergeUniqueOptions<T extends { value: string }>(current: readonly T[], next: readonly T[]): T[] {
  const seen = new Set(current.map((option) => option.value))
  return [
    ...current,
    ...next.filter((option) => {
      if (seen.has(option.value)) return false
      seen.add(option.value)
      return true
    }),
  ]
}
