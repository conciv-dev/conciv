import {Effect, FileSystem, Layer, Path} from 'effect'
import postcss, {type ChildNode, type Rule} from 'postcss'
import type {Dialect, TokenEntry, TokenScheme} from '../model/dialect.js'
import type {Fingerprint} from '../model/tree.js'
import {NO_DIALECT} from '../pairing/tolerances.js'
import {Vocabulary} from '../services/vocabulary.js'

const STYLESHEETS = '**/*.css'

const UNREAD = ''

const NOT_A_PROJECT_STYLESHEET: readonly string[] = [
  '**/node_modules/**',
  '**/dist/**',
  '**/build/**',
  '**/coverage/**',
  '**/.generated/**',
  '**/.next/**',
  '**/.turbo/**',
  '**/.output/**',
]

const MAX_STYLESHEETS = 200

const ROOT_SELECTORS: readonly string[] = [':root', ':host', 'html', ':where(:root)', ':root,:host']

const CUSTOM_PROPERTY = '--'

const LIGHT_DARK = 'light-dark('

const CLOSE = ')'

const SPACES_SOMETHING = /(^|-)(space|spacing|gap|pad|padding|inset|gutter|size|sizes|step|rhythm|track)(s?)(-|$|\d)/

const LENGTH = /^(-?\d+(?:\.\d+)?)(px|rem)$/

const ROOT_FONT_SIZE_PX = 16

const PIXELS_PER_UNIT: Readonly<Record<string, number>> = {px: 1, rem: ROOT_FONT_SIZE_PX}

const CONTAINER_QUERY = /@container|container-type\s*:|\d(?:cqi|cqw|cqh|cqb|cqmin|cqmax)\b/

export const readLengthPx = (value: string): number | null => {
  const read = LENGTH.exec(value.trim())
  const amount = read?.[1]
  const unit = read?.[2]
  if (amount === undefined || unit === undefined) return null
  const per = PIXELS_PER_UNIT[unit]
  return per === undefined ? null : Number(amount) * per
}

const readSchemed = (value: string): readonly {readonly value: string; readonly scheme: TokenScheme}[] => {
  if (!value.startsWith(LIGHT_DARK) || !value.endsWith(CLOSE)) return [{value, scheme: 'any'}]
  const [light, dark, ...rest] = postcss.list.comma(value.slice(LIGHT_DARK.length, -CLOSE.length))
  if (light === undefined || dark === undefined || rest.length > 0) return [{value, scheme: 'any'}]
  return [
    {value: light, scheme: 'light'},
    {value: dark, scheme: 'dark'},
  ]
}

const namesTheRoot = (node: ChildNode): node is Rule =>
  node.type === 'rule' && node.selectors.some((selector) => ROOT_SELECTORS.includes(selector))

export const readTokens = (input: {readonly source: string; readonly css: string}): readonly TokenEntry[] =>
  postcss
    .parse(input.css)
    .nodes.filter(namesTheRoot)
    .flatMap((rule) =>
      rule.nodes.flatMap((node) => {
        if (node.type !== 'decl' || !node.prop.startsWith(CUSTOM_PROPERTY)) return []
        if (!SPACES_SOMETHING.test(node.prop.slice(CUSTOM_PROPERTY.length))) return []
        return readSchemed(node.value.trim()).flatMap((schemed) =>
          readLengthPx(schemed.value) === null
            ? []
            : [
                {
                  name: node.prop,
                  value: schemed.value,
                  scheme: schemed.scheme,
                  source: input.source,
                  from: 'parsed',
                } satisfies TokenEntry,
              ],
        )
      }),
    )

export const makeDialect = (input: {
  readonly tokens: readonly TokenEntry[]
  readonly containerQueries: boolean
}): Dialect => {
  const firstNamed = new Map<string, TokenEntry>()
  for (const token of input.tokens) {
    const named = `${token.name}|${token.scheme}`
    if (!firstNamed.has(named)) firstNamed.set(named, token)
  }
  const tokens = [...firstNamed.values()]
  const authored = new Map(tokens.map((token) => [token.name, `var(${token.name})`]))
  return {tokens, authored: (token) => authored.get(token) ?? null, containerQueries: input.containerQueries}
}

const readProjectDialect = (input: {
  readonly fs: FileSystem.FileSystem
  readonly path: Path.Path
  readonly root: string
}): Effect.Effect<Dialect> =>
  Effect.gen(function* () {
    const found = yield* input.fs
      .glob(STYLESHEETS, {root: input.root, exclude: NOT_A_PROJECT_STYLESHEET})
      .pipe(Effect.orElseSucceed((): readonly string[] => []))
    const sheets = yield* Effect.forEach(found.toSorted().slice(0, MAX_STYLESHEETS), (file) =>
      input.fs.readFileString(input.path.resolve(input.root, file)).pipe(
        Effect.orElseSucceed(() => UNREAD),
        Effect.map((css) => ({source: input.path.relative(input.root, file), css})),
      ),
    )
    const read = yield* Effect.forEach(sheets, (sheet) =>
      Effect.try(() => readTokens(sheet)).pipe(Effect.orElseSucceed((): readonly TokenEntry[] => [])),
    )
    const tokens = read.flat()
    const containerQueries = sheets.some((sheet) => CONTAINER_QUERY.test(sheet.css))
    return tokens.length === 0 && !containerQueries ? NO_DIALECT : makeDialect({tokens, containerQueries})
  })

export const projectVocabularyLayer = (root: string) =>
  Layer.effect(Vocabulary)(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const read = readProjectDialect({fs, path, root})
      const spoken = new Map<string, Dialect>()
      return {
        at: (fingerprint: Fingerprint) =>
          Effect.gen(function* () {
            const held = spoken.get(fingerprint)
            if (held !== undefined) return held
            const dialect = yield* read
            spoken.set(fingerprint, dialect)
            return dialect
          }),
      }
    }),
  )
