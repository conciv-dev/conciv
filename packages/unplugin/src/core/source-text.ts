import {createHash} from 'node:crypto'

const HASHBANG = /^#![^\n]*\n?/u

const BLANK = /^\s+/u

const LINE_COMMENT = /^\/\/[^\n]*/u

const BLOCK_COMMENT = /^\/\*[\s\S]*?\*\//u

const DIRECTIVE = /^(['"])[^'"\n]*\1[^\S\n]*(?:;|(?=\n)|$)/u

function skipped(rest: string): number {
  return (
    BLANK.exec(rest)?.[0].length ?? LINE_COMMENT.exec(rest)?.[0].length ?? BLOCK_COMMENT.exec(rest)?.[0].length ?? 0
  )
}

function prologueEnd(code: string): number {
  let end = HASHBANG.exec(code)?.[0].length ?? 0
  let at = end

  for (;;) {
    const skip = skipped(code.slice(at))

    if (skip > 0) {
      at += skip
      continue
    }

    const directive = DIRECTIVE.exec(code.slice(at))?.[0]

    if (directive === undefined) return end

    at += directive.length
    end = at
  }
}

function afterPrologue(code: string, text: string): string {
  const end = prologueEnd(code)
  const head = code.slice(0, end)
  const rest = code.slice(end)
  const body = rest.startsWith('\n') ? rest.slice(1) : rest

  if (body.startsWith(text)) return code

  if (head === '') return `${text}${body}`

  return head.endsWith('\n') ? `${head}${text}${body}` : `${head}\n${text}${body}`
}

const BINDING_PREFIX = '__concivPageHooks'

function bindingFor(specifier: string): string {
  return `${BINDING_PREFIX}${createHash('sha256').update(specifier).digest('hex').slice(0, 8)}`
}

function freeBinding(code: string, specifier: string): string {
  const taken = bindingFor(specifier)
  const used = new RegExp(`\\b${taken}(_*)\\b`, 'gu')
  const longest = [...code.matchAll(used)].reduce((most, match) => Math.max(most, (match[1] ?? '').length + 1), 0)

  return `${taken}${'_'.repeat(longest)}`
}

function imported(code: string, specifier: string): boolean {
  const from = JSON.stringify(specifier).replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`)

  return new RegExp(`import \\* as ${BINDING_PREFIX}\\w* from ${from}`, 'u').test(code)
}

export function withRuntimeImport(code: string, specifier: string): string {
  if (imported(code, specifier)) return code

  const binding = freeBinding(code, specifier)

  return afterPrologue(code, `import * as ${binding} from ${JSON.stringify(specifier)}\nvoid ${binding}\n`)
}

export function addPrelude(code: string, specifiers: readonly string[]): string {
  return [...new Set(specifiers)].toReversed().reduce(withRuntimeImport, code)
}

export function asInlineBlock(source: string): string {
  if (source === '') return ''

  return ['{', 'const runConcivHooks = () => {', source.trimEnd(), '}', 'runConcivHooks()', '}', ''].join('\n')
}

export function withInlinedSource(code: string, source: string): string {
  if (source === '') return code

  return afterPrologue(code, source.endsWith('\n') ? source : `${source}\n`)
}
