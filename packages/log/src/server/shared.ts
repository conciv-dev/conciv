export function makeRunId(): string {
  return crypto.randomUUID().slice(0, 8)
}

export function jsonText(value: unknown): string {
  const ancestors: unknown[] = []
  return JSON.stringify(value, function (this: unknown, _key, field: unknown) {
    if (typeof field === 'bigint') return field.toString()
    if (typeof field !== 'object' || field === null) return field
    while (ancestors.length > 0 && ancestors.at(-1) !== this) ancestors.pop()
    if (ancestors.includes(field)) return '[Circular]'
    ancestors.push(field)
    return field
  })
}
