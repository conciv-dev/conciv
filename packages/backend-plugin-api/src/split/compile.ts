import babel from '@babel/core'
import {deadCodeElimination} from 'babel-dead-code-elimination'
import {parserPlugins, type Lang} from './lang.js'

type File = babel.ParseResult

type Source = {readonly code: string; readonly lang: Lang}

type Halves = {readonly entry: string; readonly shared: string}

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

function identifiersFromPattern(node: babel.types.Node | null | undefined): readonly string[] {
  if (!node) return []
  if (t.isIdentifier(node)) return [node.name]
  if (t.isAssignmentPattern(node)) return identifiersFromPattern(node.left)
  if (t.isRestElement(node)) return identifiersFromPattern(node.argument)

  if (t.isObjectPattern(node))
    return node.properties.flatMap((property) =>
      t.isObjectProperty(property) ? identifiersFromPattern(property.value) : identifiersFromPattern(property.argument),
    )

  if (t.isArrayPattern(node)) return node.elements.flatMap((element) => identifiersFromPattern(element))

  return []
}

function identifiersIn(node: babel.types.Node): Set<string> {
  const names = new Set<string>()

  t.traverseFast(node, (child) => {
    if (t.isIdentifier(child)) names.add(child.name)
  })

  return names
}

function declaredIn(statement: babel.types.Statement): babel.types.Node {
  if (t.isExportNamedDeclaration(statement) && statement.declaration) return statement.declaration
  if (t.isExportDefaultDeclaration(statement)) return statement.declaration
  return statement
}

function localBindings(statement: babel.types.Statement, into: Set<string>): void {
  const declaration = declaredIn(statement)

  if (t.isImportDeclaration(declaration)) for (const specifier of declaration.specifiers) into.add(specifier.local.name)

  if (t.isVariableDeclaration(declaration))
    for (const declarator of declaration.declarations)
      for (const name of identifiersFromPattern(declarator.id)) into.add(name)

  if (t.isFunctionDeclaration(declaration) && declaration.id) into.add(declaration.id.name)
  if (t.isClassDeclaration(declaration) && declaration.id) into.add(declaration.id.name)
}

function isTypeOnly(statement: babel.types.Statement): boolean {
  if (t.isImportDeclaration(statement)) return statement.importKind === 'type'

  return (
    t.isTSTypeAliasDeclaration(statement) ||
    t.isTSInterfaceDeclaration(statement) ||
    t.isTSDeclareFunction(statement) ||
    t.isTSModuleDeclaration(statement)
  )
}

function withoutTypes(ast: File): void {
  ast.program.body = ast.program.body.filter((statement: babel.types.Statement) => !isTypeOnly(statement))

  for (const statement of ast.program.body)
    if (t.isImportDeclaration(statement))
      statement.specifiers = statement.specifiers.filter(
        (specifier) => !t.isImportSpecifier(specifier) || specifier.importKind !== 'type',
      )
}

function strippedStatements(ast: File): void {
  const bound = new Set<string>()

  for (const statement of ast.program.body) localBindings(statement, bound)

  ast.program.body = ast.program.body.filter((statement: babel.types.Statement) => {
    if (!t.isExpressionStatement(statement)) return true

    return [...identifiersIn(statement)].some((name) => bound.has(name))
  })
}

function unwrapExports(ast: File): void {
  const body: babel.types.Statement[] = []

  for (const statement of ast.program.body) {
    if (t.isExportNamedDeclaration(statement)) {
      if (statement.declaration) body.push(statement.declaration)
      continue
    }

    if (t.isExportDefaultDeclaration(statement)) {
      const declaration = statement.declaration

      if ((t.isFunctionDeclaration(declaration) || t.isClassDeclaration(declaration)) && declaration.id)
        body.push(declaration)

      continue
    }

    if (t.isExportAllDeclaration(statement)) continue

    body.push(statement)
  }

  ast.program.body = body
}

function appended(ast: File, source: Source): readonly babel.types.Statement[] {
  const added = parsedModule(source).program.body

  ast.program.body.push(...added)

  return added
}

function exportedNames(ast: File): readonly string[] {
  const names = new Set<string>()

  for (const statement of ast.program.body) localBindings(statement, names)

  return [...names].toSorted((one, other) => one.localeCompare(other))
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

type Lifted = {readonly ast: File; readonly carried: readonly babel.types.Statement[]}

function liftedModule(engine: Source, lifted: string): Lifted {
  const ast = parsedModule(engine)

  withoutTypes(ast)
  unwrapExports(ast)

  const carried = appended(ast, {code: lifted, lang: engine.lang})

  deadCodeElimination(ast)
  strippedStatements(ast)

  return {ast, carried}
}

export function selfContainedHalf(engine: Source, lifted: string): string {
  return `${printed(liftedModule(engine, lifted).ast)}\n`
}

export function splitHalves(engine: Source, lifted: {readonly code: string; readonly shared: string}): Halves {
  const {ast, carried} = liftedModule(engine, lifted.code)
  const lifts = new Set<babel.types.Statement>(carried)

  ast.program.body = ast.program.body.filter((statement: babel.types.Statement) => !lifts.has(statement))

  const names = exportedNames(ast)

  if (names.length === 0)
    return {entry: `${printed(parsedModule({code: lifted.code, lang: engine.lang}))}\n`, shared: ''}

  ast.program.body.push(
    t.exportNamedDeclaration(
      null,
      names.map((name) => t.exportSpecifier(t.identifier(name), t.identifier(name))),
    ),
  )

  const entry = parsedModule({
    code: `import {${names.join(', ')}} from ${JSON.stringify(lifted.shared)}\n${lifted.code}`,
    lang: engine.lang,
  })

  deadCodeElimination(entry)

  return {entry: `${printed(entry)}\n`, shared: `${printed(ast)}\n`}
}
