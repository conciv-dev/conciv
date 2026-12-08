export function makeRunId(): string {
  return crypto.randomUUID().slice(0, 8)
}

export function jsonText(value: unknown): string {
  const seen = new WeakSet<object>()
  return JSON.stringify(value, (_key, field: unknown) => {
    if (typeof field === 'bigint') return field.toString()
    if (typeof field !== 'object' || field === null) return field
    if (seen.has(field)) return '[Circular]'
    seen.add(field)
    return field
  })
}
