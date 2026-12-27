export const RUNTIME_ID = 'virtual:conciv-viewport/runtime'

export const RESOLVED_RUNTIME_ID = `\0${RUNTIME_ID}`

const IMPORT_LINE = `import ${JSON.stringify(RUNTIME_ID)}\n`

const LEADING_DIRECTIVE = /^\s*(['"])use [a-z-]+\1;?[^\S\n]*\n/u

const SCRIPT_EXTENSIONS = ['', '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.mts', '.cts']

function extension(id: string): string {
  const path = id.split(/[?#]/u)[0] ?? ''
  const dot = path.lastIndexOf('.')
  return dot > path.lastIndexOf('/') ? path.slice(dot) : ''
}

export function claims(id: string): boolean {
  if (id.startsWith('\0') || id === RUNTIME_ID) return false
  return SCRIPT_EXTENSIONS.includes(extension(id))
}

export function withRuntimeImport(code: string): string {
  if (code.startsWith(IMPORT_LINE)) return code
  const directive = LEADING_DIRECTIVE.exec(code)?.[0]
  if (directive === undefined) return `${IMPORT_LINE}${code}`
  const body = code.slice(directive.length)
  return body.startsWith(IMPORT_LINE) ? code : `${directive}${IMPORT_LINE}${body}`
}
