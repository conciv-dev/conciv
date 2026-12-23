import {parseAst} from 'rolldown/parseAst'
import {PAGE_HOOKS_GLOBAL} from './page-global.js'

export type Lang = 'js' | 'jsx' | 'ts' | 'tsx'

export type Range = {readonly start: number; readonly end: number}

type AstNode = {readonly type: string; readonly [key: string]: unknown}

type Scope = Set<string>

type Binding = {readonly range: Range; readonly dependencies: ReadonlySet<string>}

const FUNCTIONS: readonly string[] = ['ArrowFunctionExpression', 'FunctionDeclaration', 'FunctionExpression']

const DECLARATIONS: readonly string[] = ['FunctionDeclaration', 'ClassDeclaration']

const LOOPS: readonly string[] = ['ForStatement', 'ForInStatement', 'ForOfStatement']

const UNREFERENCED: readonly string[] = [
  'start',
  'end',
  'type',
  'label',
  'typeAnnotation',
  'returnType',
  'typeParameters',
]

const SPECIFIERS: readonly string[] = [
  'ImportSpecifier',
  'ImportDefaultSpecifier',
  'ImportNamespaceSpecifier',
  'ExportSpecifier',
]

function isAstNode(value: unknown): value is AstNode {
  if (typeof value !== 'object' || value === null) return false
  const type: unknown = Reflect.get(value, 'type')

  return typeof type === 'string'
}

function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : []
}

function readName(value: unknown): string | undefined {
  if (!isAstNode(value)) return undefined
  const name: unknown = value.name

  return typeof name === 'string' ? name : undefined
}

function readRange(node: AstNode): Range | undefined {
  const start: unknown = node.start
  const end: unknown = node.end

  return typeof start === 'number' && typeof end === 'number' ? {start, end} : undefined
}

function patternNames(node: unknown, into: Scope): void {
  if (!isAstNode(node)) return

  const named = node.type === 'Identifier' ? readName(node) : undefined

  if (named !== undefined) return void into.add(named)
  if (node.type === 'AssignmentPattern') return patternNames(node.left, into)
  if (node.type === 'RestElement') return patternNames(node.argument, into)
  if (node.type === 'Property') return patternNames(node.value, into)

  for (const child of [...asArray(node.properties), ...asArray(node.elements)]) patternNames(child, into)
}

function declaredNames(statement: AstNode, into: Scope): void {
  const declared = isAstNode(statement.declaration) ? statement.declaration : statement

  if (declared.type === 'VariableDeclaration')
    for (const declarator of asArray(declared.declarations))
      if (isAstNode(declarator)) patternNames(declarator.id, into)

  if (DECLARATIONS.includes(declared.type)) patternNames(declared.id, into)
  if (declared.type !== 'ImportDeclaration') return

  for (const specifier of asArray(declared.specifiers)) if (isAstNode(specifier)) patternNames(specifier.local, into)
}

function blockBindings(body: unknown, into: Scope): void {
  for (const statement of asArray(body)) if (isAstNode(statement)) declaredNames(statement, into)
}

function unreferenced(parent: AstNode, key: string): boolean {
  if (UNREFERENCED.includes(key) || SPECIFIERS.includes(parent.type)) return true
  if (key !== 'property' && key !== 'key') return false

  return parent.computed !== true
}

function patternReferences(node: unknown, scopes: readonly Scope[], found: Set<string>): void {
  if (!isAstNode(node) || node.type === 'Identifier') return

  if (node.type === 'AssignmentPattern') {
    patternReferences(node.left, scopes, found)

    return references(node.right, scopes, found)
  }

  if (node.type === 'RestElement') return patternReferences(node.argument, scopes, found)

  if (node.type === 'Property') {
    if (node.computed === true) references(node.key, scopes, found)

    return patternReferences(node.value, scopes, found)
  }

  if (node.type === 'ObjectPattern' || node.type === 'ArrayPattern') {
    for (const child of [...asArray(node.properties), ...asArray(node.elements)])
      patternReferences(child, scopes, found)

    return
  }

  references(node, scopes, found)
}

function blockReferences(body: unknown, scopes: readonly Scope[], found: Set<string>): void {
  const block: Scope = new Set()

  blockBindings(body, block)

  const inner = [...scopes, block]

  for (const statement of asArray(body)) references(statement, inner, found)
}

function functionReferences(node: AstNode, scopes: readonly Scope[], found: Set<string>): void {
  const params: Scope = new Set()

  for (const param of asArray(node.params)) patternNames(param, params)
  patternNames(node.id, params)

  const inner = [...scopes, params]

  for (const param of asArray(node.params)) patternReferences(param, inner, found)
  if (!isAstNode(node.body)) return
  if (node.body.type !== 'BlockStatement') return references(node.body, inner, found)

  blockReferences(node.body.body, inner, found)
}

function clauseReferences(node: AstNode, scopes: readonly Scope[], found: Set<string>): void {
  const caught: Scope = new Set()

  patternNames(node.param, caught)

  const inner = [...scopes, caught]

  patternReferences(node.param, inner, found)
  if (isAstNode(node.body)) blockReferences(node.body.body, inner, found)
}

function loopReferences(node: AstNode, scopes: readonly Scope[], found: Set<string>): void {
  const loop: Scope = new Set()

  for (const declared of [node.init, node.left]) if (isAstNode(declared)) declaredNames(declared, loop)

  descend(node, [...scopes, loop], found)
}

function references(node: unknown, scopes: readonly Scope[], found: Set<string>): void {
  if (Array.isArray(node)) {
    for (const item of node) references(item, scopes, found)

    return
  }

  if (!isAstNode(node)) return

  const named = node.type === 'Identifier' || node.type === 'JSXIdentifier' ? readName(node) : undefined

  if (named !== undefined) {
    if (!scopes.some((scope) => scope.has(named))) found.add(named)

    return
  }

  if (FUNCTIONS.includes(node.type)) return functionReferences(node, scopes, found)
  if (node.type === 'CatchClause') return clauseReferences(node, scopes, found)
  if (node.type === 'BlockStatement') return blockReferences(node.body, scopes, found)
  if (LOOPS.includes(node.type)) return loopReferences(node, scopes, found)

  if (node.type === 'VariableDeclarator') {
    patternNames(node.id, scopes[scopes.length - 1] ?? new Set())
    patternReferences(node.id, scopes, found)

    return references(node.init, scopes, found)
  }

  descend(node, scopes, found)
}

function descend(node: AstNode, scopes: readonly Scope[], found: Set<string>): void {
  for (const [key, child] of Object.entries(node)) if (!unreferenced(node, key)) references(child, scopes, found)
}

function moduleBindings(body: unknown): ReadonlyMap<string, Binding> {
  const bindings = new Map<string, Binding>()
  const names = new Set<string>()

  for (const statement of asArray(body)) if (isAstNode(statement)) declaredNames(statement, names)

  for (const statement of asArray(body)) {
    if (!isAstNode(statement)) continue
    const range = readRange(statement)
    const bound: Scope = new Set()

    declaredNames(statement, bound)
    if (range === undefined || bound.size === 0) continue

    const referenced = new Set<string>()

    references(statement, [new Set()], referenced)
    const dependencies = new Set([...referenced].filter((name) => names.has(name) && !bound.has(name)))

    for (const name of bound) bindings.set(name, {range, dependencies})
  }

  return bindings
}

function expanded(referenced: Iterable<string>, bindings: ReadonlyMap<string, Binding>): ReadonlySet<string> {
  const kept = new Set<string>()
  const queue = [...referenced]

  while (queue.length > 0) {
    const name = queue.pop()

    if (name === undefined || kept.has(name)) continue

    kept.add(name)
    for (const dependency of bindings.get(name)?.dependencies ?? []) queue.push(dependency)
  }

  return kept
}

function keptSource(code: string, kept: ReadonlySet<string>, bindings: ReadonlyMap<string, Binding>): string[] {
  const ranges = new Map<number, Range>()

  for (const name of kept) {
    const range = bindings.get(name)?.range

    if (range !== undefined) ranges.set(range.start, range)
  }

  return [...ranges.values()]
    .sort((one, other) => one.start - other.start)
    .map((range) => code.slice(range.start, range.end))
}

function parsedDefinition(code: string, lang: Lang) {
  const program = parseAst(code, {lang}, `definition.${lang}`)
  const named = (callee: Callee) => calleeName(callee) === 'define'

  return {program, defined: program.body.map((statement) => definedObject(statement, named)).find((object) => object)}
}

type Statement = ReturnType<typeof parseAst>['body'][number]

type Declared = Extract<Statement, {type: 'ExportDefaultDeclaration'}>['declaration']

type Callee = Extract<Declared, {type: 'CallExpression'}>['callee']

function calleeName(callee: Callee): string {
  if (callee.type === 'Identifier') return callee.name
  if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier') return callee.property.name

  return ''
}

function definedObject(statement: Statement, isDefine: (callee: Callee) => boolean) {
  const declared: readonly (Declared | null | undefined)[] =
    statement.type === 'VariableDeclaration'
      ? statement.declarations.map((declarator) => declarator.init)
      : [statement.type === 'ExportDefaultDeclaration' ? statement.declaration : undefined]
  const call = declared.find((init) => init?.type === 'CallExpression' && isDefine(init.callee))
  const defined = call?.type === 'CallExpression' ? call.arguments[0] : undefined

  return defined?.type === 'ObjectExpression' ? defined : undefined
}

type Defined = NonNullable<ReturnType<typeof definedObject>>

function propertyNamed(defined: Defined, name: string) {
  const property = defined.properties.find(
    (candidate) => candidate.type === 'Property' && candidate.key.type === 'Identifier' && candidate.key.name === name,
  )

  return property?.type === 'Property' ? property : undefined
}

const ENGINE_PACKAGE = /^@conciv\/backend-plugin-api([/]|$)/u

const ENGINE_NAMESPACE = 'Plugin'

const DEFINE = 'define'

type Defines = {readonly direct: ReadonlySet<string>; readonly namespaces: ReadonlySet<string>}

export type EngineId = {readonly id?: string; readonly problem?: string}

function fromEngine(statement: AstNode): boolean {
  if (statement.type !== 'ImportDeclaration') return false

  const source = isAstNode(statement.source) ? statement.source.value : undefined

  return typeof source === 'string' && ENGINE_PACKAGE.test(source)
}

function definedBy(specifier: unknown): {readonly local: string; readonly namespace: boolean} | undefined {
  if (!isAstNode(specifier)) return undefined

  const local = readName(specifier.local)

  if (local === undefined) return undefined
  if (specifier.type === 'ImportNamespaceSpecifier') return {local, namespace: true}
  if (specifier.type !== 'ImportSpecifier') return undefined

  const imported = readName(specifier.imported)

  if (imported === ENGINE_NAMESPACE) return {local, namespace: true}

  return imported === DEFINE ? {local, namespace: false} : undefined
}

function importedDefines(body: unknown): Defines {
  const direct = new Set<string>()
  const namespaces = new Set<string>()

  for (const statement of asArray(body)) {
    if (!isAstNode(statement) || !fromEngine(statement)) continue

    for (const specifier of asArray(statement.specifiers)) {
      const defined = definedBy(specifier)

      if (defined !== undefined) (defined.namespace ? namespaces : direct).add(defined.local)
    }
  }

  return {direct, namespaces}
}

function isEngineDefine(callee: Callee, defines: Defines): boolean {
  if (callee.type === 'Identifier') return defines.direct.has(callee.name)
  if (callee.type !== 'MemberExpression' || callee.computed) return false
  if (callee.property.type !== 'Identifier' || callee.property.name !== DEFINE) return false

  return callee.object.type === 'Identifier' && defines.namespaces.has(callee.object.name)
}

export function declaredId(code: string, lang: Lang): EngineId {
  const program = parseAst(code, {lang}, `definition.${lang}`)
  const defines = importedDefines(program.body)

  if (defines.direct.size === 0 && defines.namespaces.size === 0) return {}

  const defined = program.body
    .map((statement) => definedObject(statement, (callee) => isEngineDefine(callee, defines)))
    .find((object) => object)

  if (defined === undefined) return {}

  const property = propertyNamed(defined, 'id')

  if (property?.value.type === 'Literal' && typeof property.value.value === 'string') return {id: property.value.value}

  return {
    problem: `declares a plugin's engine part whose id the build cannot read, so write it there as a string literal`,
  }
}

const MARKER = 'defineBundlerHook'

const HOOKS_KEY = 'hooks'

const REGISTRATIONS: readonly string[] = ['inject', 'transform', 'resolveId', 'load']

type Hooks = {readonly property: AstNode; readonly declaration: AstNode; readonly injected: readonly AstNode[]}

type Read = {readonly hooks?: Hooks; readonly problem?: string}

function markerName(body: unknown): string | undefined {
  for (const statement of asArray(body)) {
    if (!isAstNode(statement) || statement.type !== 'ImportDeclaration') continue

    for (const specifier of asArray(statement.specifiers)) {
      if (!isAstNode(specifier) || specifier.type !== 'ImportSpecifier') continue
      if (readName(specifier.imported) === MARKER) return readName(specifier.local) ?? MARKER
    }
  }

  return undefined
}

function walk(node: unknown, visit: (node: AstNode) => void): void {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit)

    return
  }

  if (!isAstNode(node)) return

  visit(node)
  for (const child of Object.values(node)) walk(child, visit)
}

function readSource(code: string, node: AstNode): string | undefined {
  const range = readRange(node)

  return range === undefined ? undefined : code.slice(range.start, range.end)
}

function excerpt(code: string, node: AstNode): string {
  const source = (readSource(code, node) ?? '').split('\n')[0]?.trim() ?? ''

  return source.length > 80 ? `${source.slice(0, 80)}…` : source
}

function registeredOn(node: unknown, named: string): string | undefined {
  if (!isAstNode(node) || node.type !== 'CallExpression') return undefined

  const callee = node.callee

  if (!isAstNode(callee) || callee.type !== 'MemberExpression' || callee.computed === true) return undefined
  if (readName(callee.object) !== named) return undefined

  const method = readName(callee.property)

  return method !== undefined && REGISTRATIONS.includes(method) ? method : undefined
}

function registeredCalls(code: string, body: AstNode, named: string): readonly AstNode[] | string {
  if (body.type !== 'BlockStatement')
    return registeredOn(body, named) === undefined ? unregistered(code, body, named) : [body]

  const calls: AstNode[] = []

  for (const statement of asArray(body.body)) {
    if (!isAstNode(statement)) continue

    const call = statement.type === 'ExpressionStatement' ? statement.expression : undefined

    if (!isAstNode(call) || registeredOn(call, named) === undefined) return unregistered(code, statement, named)

    calls.push(call)
  }

  return calls
}

function unregistered(code: string, node: AstNode, named: string): string {
  return `the function handed to ${MARKER} may only register its hooks, one call per statement (${REGISTRATIONS.map(
    (method) => `${named}.${method}(...)`,
  ).join(', ')}), so the build can prove what runs on the page: it found \`${excerpt(code, node)}\``
}

function strayInject(code: string, body: AstNode, named: string, calls: readonly AstNode[]): string | undefined {
  const registered = new Set(calls)
  let stray: AstNode | undefined

  walk(body, (node) => {
    if (registeredOn(node, named) !== 'inject' || registered.has(node)) return

    stray ??= node
  })

  return stray === undefined
    ? undefined
    : `every ${named}.inject of ${MARKER} must stand as its own statement in the declaration body, so the build can prove it runs: it found \`${excerpt(code, stray)}\``
}

function injectedIn(code: string, property: AstNode): Read {
  const declaration = asArray(isAstNode(property.value) ? property.value.arguments : [])[0]

  if (!isAstNode(declaration) || !FUNCTIONS.includes(declaration.type))
    return {problem: `the hooks handed to ${MARKER} must be written there as a function`}

  const param = asArray(declaration.params)[0]
  const named = isAstNode(param) && param.type === 'Identifier' ? readName(param) : undefined
  const body = declaration.body

  if (named === undefined)
    return {problem: `the function handed to ${MARKER} must take its context as one named parameter`}
  if (!isAstNode(body)) return {problem: `the function handed to ${MARKER} must be written there with a body`}

  const calls = registeredCalls(code, body, named)

  if (typeof calls === 'string') return {problem: calls}

  const stray = strayInject(code, body, named, calls)

  if (stray !== undefined) return {problem: stray}

  const injected: AstNode[] = []

  for (const call of calls) {
    if (registeredOn(call, named) !== 'inject') continue

    const argument = asArray(call.arguments)[0]

    if (!isAstNode(argument) || !FUNCTIONS.includes(argument.type))
      return {
        problem: `${named}.inject must be handed a function written there, because the build lifts it into the page: it found \`${excerpt(code, call)}\``,
      }

    injected.push(argument)
  }

  return {hooks: {property, declaration, injected}}
}

function markedProperty(defined: Defined, marker: string): AstNode | undefined {
  for (const property of asArray(defined.properties)) {
    if (!isAstNode(property) || property.type !== 'Property') continue

    const call = property.value

    if (isAstNode(call) && call.type === 'CallExpression' && readName(call.callee) === marker) return property
  }

  return undefined
}

function enforceProblem(code: string, defined: Defined): string | undefined {
  const enforce = propertyNamed(defined, 'enforce')

  if (enforce === undefined) return undefined
  if (enforce.value.type === 'Literal' && typeof enforce.value.value === 'string') return undefined

  return `the enforce of a definition that declares ${HOOKS_KEY} must be written there as a string, because the page reads it out of the half the build emits: it found \`${code.slice(enforce.value.start, enforce.value.end)}\``
}

function readHooks(code: string, lang: Lang): Read {
  const {program, defined} = parsedDefinition(code, lang)
  const marker = markerName(program.body)
  const property = defined === undefined || marker === undefined ? undefined : markedProperty(defined, marker)

  if (defined === undefined || property === undefined) return {}

  const key = readName(property.key) ?? 'a key the build cannot read'

  if (key !== HOOKS_KEY)
    return {
      problem: `${MARKER} declares a plugin's bundler side, which the build splits out of ${HOOKS_KEY}, so it cannot be declared as ${key}`,
    }

  const enforce = enforceProblem(code, defined)

  return enforce === undefined ? injectedIn(code, property) : {problem: enforce}
}

function keptFor(code: string, body: unknown, nodes: readonly AstNode[]): string[] {
  const bindings = moduleBindings(body)
  const referenced = new Set<string>()

  for (const node of nodes) references(node, [new Set()], referenced)

  return keptSource(code, expanded(referenced, bindings), bindings)
}

export function hooksProblem(code: string, lang: Lang): string | undefined {
  return readHooks(code, lang).problem
}

export function declaresBundlerHook(code: string, lang: Lang): boolean {
  const {program, defined} = parsedDefinition(code, lang)
  const marker = markerName(program.body)

  return defined !== undefined && marker !== undefined && markedProperty(defined, marker) !== undefined
}

export function splitSetup(code: string, lang: Lang): Range | undefined {
  const {defined} = parsedDefinition(code, lang)

  if (defined === undefined) return undefined

  return propertyNamed(defined, 'setup')
}

type Injected = {
  readonly program: ReturnType<typeof parsedDefinition>['program']
  readonly declared: string
  readonly functions: readonly string[]
  readonly nodes: readonly AstNode[]
}

type PageHalf = {readonly entry: string; readonly shared: string}

function injectedParts(code: string, lang: Lang): Injected | undefined {
  const {program, defined} = parsedDefinition(code, lang)
  const {hooks} = readHooks(code, lang)

  if (defined === undefined || hooks === undefined || hooks.injected.length === 0) return undefined

  const functions = hooks.injected.map((node) => readSource(code, node)).filter((source) => source !== undefined)

  if (functions.length !== hooks.injected.length) return undefined

  const enforce = propertyNamed(defined, 'enforce')

  return {
    program,
    declared: enforce === undefined ? '' : `enforce: ${code.slice(enforce.value.start, enforce.value.end)}, `,
    functions,
    nodes: hooks.injected,
  }
}

function installedDefinition(parts: Injected, options: {readonly id: string; readonly exported: boolean}): string[] {
  const key = JSON.stringify(options.id)

  return [
    `${options.exported ? 'export ' : ''}const definition = {${parts.declared}injected: [${parts.functions.join(', ')}]}`,
    '',
    `if (typeof document !== 'undefined') {`,
    `  const hooks = (window.${PAGE_HOOKS_GLOBAL} ??= {})`,
    `  const record = (hooks[${key}] ??= {})`,
    '  const write = (level) => (fields) => void (record.logs ??= []).push({level, ...fields})',
    `  const ctx = {id: ${key}, log: {error: write('error'), warn: write('warn'), info: write('info')}}`,
    '',
    '  try {',
    '    for (const inject of definition.injected) inject(ctx)',
    '  } catch (error) {',
    '    record.error = error',
    '  }',
    '}',
    '',
  ]
}

function reachedNames(parts: Injected, bindings: ReadonlyMap<string, Binding>): readonly string[] {
  const referenced = new Set<string>()

  for (const node of parts.nodes) references(node, [new Set()], referenced)

  return [...referenced].filter((name) => bindings.has(name))
}

export function pageHooksSource(code: string, options: {readonly lang: Lang; readonly id: string}): string | undefined {
  const parts = injectedParts(code, options.lang)

  if (parts === undefined) return undefined

  return [
    ...keptFor(code, parts.program.body, parts.nodes),
    '',
    ...installedDefinition(parts, {id: options.id, exported: false}),
  ].join('\n')
}

export function pageHalfSources(
  code: string,
  options: {readonly lang: Lang; readonly id: string; readonly shared: string},
): PageHalf | undefined {
  const parts = injectedParts(code, options.lang)

  if (parts === undefined) return undefined

  const bindings = moduleBindings(parts.program.body)
  const reached = reachedNames(parts, bindings)
  const installed = installedDefinition(parts, {id: options.id, exported: true})

  if (reached.length === 0) return {entry: installed.join('\n'), shared: ''}

  const names = reached.join(', ')

  return {
    entry: [`import {${names}} from ${JSON.stringify(options.shared)}`, '', ...installed].join('\n'),
    shared: [...keptSource(code, expanded(reached, bindings), bindings), '', `export {${names}}`, ''].join('\n'),
  }
}

export function bundlerHooksSource(code: string, lang: Lang): string | undefined {
  const {program} = parsedDefinition(code, lang)
  const {hooks} = readHooks(code, lang)
  const declaration = hooks === undefined ? undefined : readSource(code, hooks.declaration)

  if (hooks === undefined || declaration === undefined) return undefined

  return [...keptFor(code, program.body, [hooks.declaration]), '', `export default ${declaration}`, ''].join('\n')
}

export function injectsOnPage(code: string, lang: Lang): boolean {
  return (readHooks(code, lang).hooks?.injected.length ?? 0) > 0
}

type Specifier = {readonly local: string; readonly range: Range; readonly named: boolean}

type Import = {readonly range: Range; readonly specifiers: readonly Specifier[]; readonly from: string}

function identifiersExcept(node: unknown, skip: Range): readonly string[] {
  if (Array.isArray(node)) return node.flatMap((item) => identifiersExcept(item, skip))
  if (!isAstNode(node)) return []

  const at = readRange(node)

  if (at !== undefined && at.start === skip.start && at.end === skip.end) return []

  const named = node.type === 'Identifier' || node.type === 'JSXIdentifier' ? readName(node) : undefined

  if (named !== undefined) return [named]

  return Object.entries(node)
    .filter(([key]) => !unreferenced(node, key))
    .flatMap(([, child]) => identifiersExcept(child, skip))
}

function declaresBindings(statement: AstNode): boolean {
  const declared = isAstNode(statement.declaration) ? statement.declaration : statement

  return declared.type === 'VariableDeclaration' || DECLARATIONS.includes(declared.type)
}

function exportedNames(statement: AstNode): readonly string[] {
  if (statement.type !== 'ExportNamedDeclaration') return []

  const names: Scope = new Set()

  if (isAstNode(statement.declaration)) declaredNames(statement, names)
  for (const specifier of asArray(statement.specifiers)) if (isAstNode(specifier)) patternNames(specifier.local, names)

  return [...names]
}

function rootNames(body: unknown, skip: Range): ReadonlySet<string> {
  const roots = new Set<string>()

  for (const statement of asArray(body)) {
    if (!isAstNode(statement) || statement.type === 'ImportDeclaration') continue

    for (const name of exportedNames(statement)) roots.add(name)
    if (declaresBindings(statement)) continue

    for (const name of identifiersExcept(statement, skip)) roots.add(name)
  }

  return roots
}

function specifiersIn(statement: AstNode): readonly Specifier[] {
  return asArray(statement.specifiers).flatMap((specifier) => {
    if (!isAstNode(specifier)) return []

    const local = readName(specifier.local)
    const at = readRange(specifier)

    if (local === undefined || at === undefined) return []

    return [{local, range: at, named: specifier.type === 'ImportSpecifier'}]
  })
}

function importsIn(body: unknown): readonly Import[] {
  return asArray(body).flatMap((statement) => {
    if (!isAstNode(statement) || statement.type !== 'ImportDeclaration') return []

    const range = readRange(statement)
    const from = isAstNode(statement.source) ? statement.source.value : undefined

    if (range === undefined || typeof from !== 'string') return []

    return [{range, specifiers: specifiersIn(statement), from}]
  })
}

function keptImport(code: string, declared: Import, kept: ReadonlySet<string>): string | undefined {
  const live = declared.specifiers.filter((specifier) => kept.has(specifier.local))

  if (live.length === declared.specifiers.length) return undefined
  if (live.length === 0) return ''

  if (live.some((specifier) => !specifier.named)) return undefined

  const text = live.map((specifier) => code.slice(specifier.range.start, specifier.range.end))

  return `import {${text.join(', ')}} from ${JSON.stringify(declared.from)}`
}

function withoutRanges(code: string, cuts: readonly {readonly range: Range; readonly text: string}[]): string {
  const ordered = cuts.toSorted((one, other) => other.range.start - one.range.start)
  let out = code

  for (const cut of ordered) out = `${out.slice(0, cut.range.start)}${cut.text}${out.slice(cut.range.end)}`

  return out
}

function afterProperty(code: string, range: Range): number {
  const rest = code.slice(range.end)
  const spaces = rest.length - rest.trimStart().length

  return rest.trimStart().startsWith(',') ? range.end + spaces + 1 : range.end
}

/**
 * The engine part with its `hooks` lifted out: the declaration, the functions it injects into the host page, and every
 * module-level binding and import that nothing else in the file still reaches, transitively. The engine bundle then
 * carries none of the browser code the declaration reached.
 *
 * @param code - The engine entry's source.
 * @param lang - The language it is written in.
 * @returns The source without the declaration and what only it used; nothing, when the file declares no hooks.
 */
export function engineWithoutHooks(code: string, lang: Lang): string | undefined {
  const {program} = parsedDefinition(code, lang)
  const {hooks} = readHooks(code, lang)

  if (hooks === undefined) return undefined

  const property = readRange(hooks.property)

  if (property === undefined) return undefined

  const bindings = moduleBindings(program.body)
  const kept = expanded(rootNames(program.body, property), bindings)

  const declaredImports = importsIn(program.body)
  const imported = new Set(declaredImports.map((declared) => declared.range.start))
  const cuts = [{range: {start: property.start, end: afterProperty(code, property)}, text: ''}]

  for (const [name, binding] of bindings) {
    if (kept.has(name) || imported.has(binding.range.start)) continue
    if (cuts.some((cut) => cut.range.start === binding.range.start)) continue

    cuts.push({range: binding.range, text: ''})
  }

  for (const declared of declaredImports) {
    const text = keptImport(code, declared, kept)

    if (text !== undefined) cuts.push({range: declared.range, text})
  }

  return withoutRanges(code, cuts)
}
