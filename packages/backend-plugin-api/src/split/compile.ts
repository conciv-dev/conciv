import babel from '@babel/core'
import {deadCodeElimination, findReferencedIdentifiers} from 'babel-dead-code-elimination'
import {parserPlugins, type Lang} from './lang.js'

type File = babel.ParseResult

type Source = {readonly code: string; readonly lang: Lang}

type Rewrite = {readonly code: string; readonly lang: Lang; readonly lifted: string}

const t = babel.types

function parsedModule(source: Source): File {
  const parsed = babel.parseSync(source.code, {
    babelrc: false,
    configFile: false,
    sourceType: 'module',
    parserOpts: {plugins: [...parserPlugins(source.lang)]},
  })

  if (parsed === null) throw new Error('the definition could not be parsed')

  return parsed
}

function withoutTypeImports(ast: File): void {
  ast.program.body = ast.program.body.filter(
    (statement: babel.types.Statement) =>
      !(t.isImportDeclaration(statement) && statement.importKind === 'type') &&
      !t.isTSTypeAliasDeclaration(statement) &&
      !t.isTSInterfaceDeclaration(statement) &&
      !t.isTSDeclareFunction(statement) &&
      !(t.isTSModuleDeclaration(statement) && statement.declare === true),
  )

  for (const statement of ast.program.body)
    if (t.isImportDeclaration(statement))
      statement.specifiers = statement.specifiers.filter(
        (specifier) => !t.isImportSpecifier(specifier) || specifier.importKind !== 'type',
      )
}

function unwrapExports(ast: File): void {
  const body: babel.types.Statement[] = []

  for (const statement of ast.program.body) {
    if (t.isExportNamedDeclaration(statement)) {
      if (statement.declaration) body.push(statement.declaration)
      continue
    }

    if (t.isExportDefaultDeclaration(statement)) continue

    if (t.isExportAllDeclaration(statement)) continue

    body.push(statement)
  }

  ast.program.body = body
}

function programScope(ast: File): babel.NodePath<babel.types.Program> {
  const found: {path: babel.NodePath<babel.types.Program> | undefined} = {path: undefined}

  babel.traverse(ast, {
    Program(path) {
      found.path = path
      path.stop()
    },
  })

  if (found.path === undefined) throw new Error('the definition has no program scope')

  return found.path
}

function withinAny(path: babel.NodePath, nodes: ReadonlySet<babel.types.Node>): boolean {
  return path.getAncestry().some((ancestor) => nodes.has(ancestor.node))
}

function namesReachedBy(
  program: babel.NodePath<babel.types.Program>,
  nodes: ReadonlySet<babel.types.Node>,
): Set<string> {
  const reached = new Set<string>()

  for (const [name, binding] of Object.entries(program.scope.bindings))
    if ([...binding.referencePaths, ...binding.constantViolations].some((reference) => withinAny(reference, nodes)))
      reached.add(name)

  return reached
}

function expandedThrough(program: babel.NodePath<babel.types.Program>, reached: Set<string>): Set<string> {
  const queue = [...reached]

  while (queue.length > 0) {
    const name = queue.pop()
    const binding = name === undefined ? undefined : program.scope.bindings[name]

    if (binding === undefined) continue

    for (const [other, candidate] of Object.entries(program.scope.bindings)) {
      if (reached.has(other)) continue

      const used = [...candidate.referencePaths, ...candidate.constantViolations].some((reference) =>
        withinAny(reference, new Set([binding.path.node])),
      )

      if (used) {
        reached.add(other)
        queue.push(other)
      }
    }
  }

  return reached
}

function runtimeTypeName(statement: babel.types.Statement): string | undefined {
  if (t.isTSEnumDeclaration(statement)) return statement.id.name

  if (t.isTSModuleDeclaration(statement) && statement.declare !== true && t.isIdentifier(statement.id))
    return statement.id.name

  return undefined
}

function collectNames(nodes: ReadonlySet<babel.types.Node>): Set<string> {
  const names = new Set<string>()

  for (const node of nodes)
    t.traverseFast(node, (child) => {
      if (t.isIdentifier(child)) names.add(child.name)
    })

  return names
}

function declaredNames(
  statement: babel.types.Statement,
  program: babel.NodePath<babel.types.Program>,
): readonly string[] {
  const runtime = runtimeTypeName(statement)
  const bound = Object.entries(program.scope.bindings)
    .filter(([, binding]) => binding.path.getAncestry().some((ancestor) => ancestor.node === statement))
    .map(([name]) => name)

  return runtime === undefined ? bound : [...bound, runtime]
}

type Retain = {
  readonly program: babel.NodePath<babel.types.Program>
  readonly kept: ReadonlySet<string>
  readonly lifted: ReadonlySet<babel.types.Node>
}

function retained(ast: File, options: Retain): void {
  const {program, kept, lifted} = options

  ast.program.body = ast.program.body.filter((statement: babel.types.Statement) => {
    if (lifted.has(statement)) return true

    const names = declaredNames(statement, program)

    return names.some((name) => kept.has(name))
  })
}

function printed(ast: File): string {
  const generated = babel.transformFromAstSync(ast, undefined, {
    babelrc: false,
    configFile: false,
    code: true,
    cloneInputAst: false,
  })

  return generated?.code ?? ''
}

export function pageHalf(rewrite: Rewrite): string {
  const ast = parsedModule({code: rewrite.code, lang: rewrite.lang})

  withoutTypeImports(ast)
  unwrapExports(ast)

  const lifted = parsedModule({code: rewrite.lifted, lang: rewrite.lang}).program.body
  const liftedNodes = new Set<babel.types.Node>(lifted)

  ast.program.body.push(...lifted)

  const program = programScope(ast)

  program.scope.crawl()

  const mentioned = collectNames(liftedNodes)
  const reached = namesReachedBy(program, liftedNodes)

  for (const statement of ast.program.body) {
    const runtime = runtimeTypeName(statement)

    if (runtime !== undefined && mentioned.has(runtime)) reached.add(runtime)
  }

  const kept = expandedThrough(program, reached)

  retained(ast, {program, kept, lifted: liftedNodes})

  return `${printed(ast)}\n`
}

export function engineWithoutHooks(source: Source): string | undefined {
  const ast = parsedModule(source)

  withoutTypeImports(ast)

  const referenced = findReferencedIdentifiers(ast)
  const found: {hooks: boolean} = {hooks: false}

  babel.traverse(ast, {
    ObjectProperty(path) {
      if (!t.isIdentifier(path.node.key, {name: 'hooks'}) || !t.isCallExpression(path.node.value)) return

      found.hooks = true
      path.remove()
      path.stop()
    },
  })

  if (!found.hooks) return undefined

  deadCodeElimination(ast, referenced)

  return printed(ast)
}
