export type LaunchFn = (file: string, line: number, column?: number) => void

export type OpenInEditor = (file: string, line?: number, column?: number) => void

export function makeEditorOpener(launch: LaunchFn, windowMs: number, now: () => number): OpenInEditor {
  const seen = new Map<string, number>()
  return (file: string, line = 1, column?: number): void => {
    const key = `${file}:${line}:${column ?? ''}`
    const timestamp = now()
    const last = seen.get(key) ?? -Infinity
    if (timestamp - last < windowMs) return
    for (const [location, openedAt] of seen) {
      if (timestamp - openedAt >= windowMs) seen.delete(location)
    }
    launch(file, line, column)
    seen.set(key, timestamp)
  }
}
