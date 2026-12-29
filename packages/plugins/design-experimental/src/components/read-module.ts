import type {JSXOpeningElement, Program, Span} from 'oxc-parser'
import {elementName, packageName, pathSpecifier} from '../identity/stamp-machine.js'
import {DEFAULT_EXPORT, type Unresolved} from '../model/component.js'
import type {Props} from '../model/nodes.js'
import type {Opening} from '../model/opening.js'

const MEMBER_MARK = '.'

const FIRST_CHARACTER = 0

export type DeclaredComponent = {
  readonly name: string
  readonly exported: string | null
}

export type UsedComponent = {
  readonly name: string
  readonly exported: string | null
  readonly specifier: string
  readonly pkg: string | null
  readonly version: string | null
  readonly file: string | null
  readonly props: Props
}

export type ImportedComponent = {
  readonly name: string
  readonly exported: string
  readonly specifier: string
  readonly pkg: string | null
  readonly file: string | null
}

export type ModuleComponents = {
  readonly file: string
  readonly declared: readonly DeclaredComponent[]
  readonly rendered: readonly string[]
  readonly used: readonly UsedComponent[]
  readonly imported: readonly ImportedComponent[]
  readonly unresolved: readonly Unresolved[]
}

const sayUnresolved = (specifier: string): string =>
  `${specifier} names neither a package nor a path, so the components it imports were read with no package and no file of their own`

const unresolvedImport = (each: ImportedComponent): boolean =>
  each.file === null && each.pkg === null && !pathSpecifier(each.specifier)

const unresolvedImports = (input: {
  readonly file: string
  readonly imported: readonly ImportedComponent[]
}): readonly Unresolved[] => {
  const held = new Map<string, Unresolved>()
  for (const each of input.imported)
    if (unresolvedImport(each))
      held.set(each.specifier, {specifier: each.specifier, file: input.file, reason: sayUnresolved(each.specifier)})
  return [...held.values()]
}

export const componentName = (name: string): boolean => {
  const first = name.charAt(FIRST_CHARACTER)
  return first !== '' && first === first.toUpperCase() && first !== first.toLowerCase()
}

const rootTag = (tag: string): string => tag.split(MEMBER_MARK)[FIRST_CHARACTER] ?? tag

export const writtenName = (name: {readonly type: string}): string | null => {
  if (name.type === 'Identifier') return 'name' in name && typeof name.name === 'string' ? name.name : null
  return 'value' in name && typeof name.value === 'string' ? name.value : null
}

export type ResolvedFiles = ReadonlyMap<string, string | null>

const importedComponents = (program: Program, files: ResolvedFiles): readonly ImportedComponent[] =>
  program.body.flatMap((statement): readonly ImportedComponent[] => {
    if (statement.type !== 'ImportDeclaration') return []
    if (statement.importKind === 'type' || statement.source.value === '') return []
    const specifier = statement.source.value
    const pkg = packageName(specifier)
    return statement.specifiers.flatMap((each): readonly ImportedComponent[] => {
      if (each.type === 'ImportNamespaceSpecifier') return []
      if (each.type === 'ImportSpecifier' && each.importKind === 'type') return []
      const name = each.local.name
      if (!componentName(name)) return []
      const exported = each.type === 'ImportSpecifier' ? writtenName(each.imported) : DEFAULT_EXPORT
      return exported === null ? [] : [{name, exported, specifier, pkg, file: files.get(specifier) ?? null}]
    })
  })

const holdsMarkup = (span: Span, nodes: readonly JSXOpeningElement[]): boolean =>
  nodes.some((node) => node.start >= span.start && node.end <= span.end)

type Declaring = NonNullable<Extract<Program['body'][number], {type: 'ExportNamedDeclaration'}>['declaration']>

const declaredNames = (declaration: Declaring, nodes: readonly JSXOpeningElement[]): readonly string[] => {
  if (declaration.type === 'FunctionDeclaration') {
    const name = declaration.id?.name ?? null
    return name !== null && componentName(name) && holdsMarkup(declaration, nodes) ? [name] : []
  }
  if (declaration.type !== 'VariableDeclaration') return []
  return declaration.declarations.flatMap((declarator): readonly string[] => {
    if (declarator.id.type !== 'Identifier' || declarator.init === null) return []
    const name = declarator.id.name
    return componentName(name) && holdsMarkup(declarator, nodes) ? [name] : []
  })
}

const namedComponents = (declaration: Declaring, nodes: readonly JSXOpeningElement[]): readonly DeclaredComponent[] =>
  declaredNames(declaration, nodes).map((name) => ({name, exported: name}))

const localComponents = (
  statement: Program['body'][number],
  nodes: readonly JSXOpeningElement[],
): readonly DeclaredComponent[] =>
  statement.type === 'FunctionDeclaration' || statement.type === 'VariableDeclaration'
    ? declaredNames(statement, nodes).map((name): DeclaredComponent => ({name, exported: null}))
    : []

const defaultComponent = (
  declaration: Extract<Program['body'][number], {type: 'ExportDefaultDeclaration'}>['declaration'],
  nodes: readonly JSXOpeningElement[],
): readonly DeclaredComponent[] => {
  const named = 'id' in declaration ? (declaration.id?.name ?? null) : null
  return named !== null && componentName(named) && holdsMarkup(declaration, nodes)
    ? [{name: named, exported: DEFAULT_EXPORT}]
    : []
}

const declaredComponents = (program: Program, nodes: readonly JSXOpeningElement[]): readonly DeclaredComponent[] =>
  program.body.flatMap((statement): readonly DeclaredComponent[] => {
    if (statement.type === 'ExportNamedDeclaration') {
      return statement.declaration === null ? [] : namedComponents(statement.declaration, nodes)
    }
    if (statement.type === 'ExportDefaultDeclaration') return defaultComponent(statement.declaration, nodes)
    return localComponents(statement, nodes)
  })

const renderedNames = (nodes: readonly JSXOpeningElement[]): readonly string[] => {
  const held = new Set<string>()
  for (const node of nodes) {
    const written = elementName(node.name)
    if (written !== null && componentName(written)) held.add(written)
  }
  return [...held]
}

const usedComponents = (input: {
  readonly file: string
  readonly openings: readonly Opening[]
  readonly imported: readonly ImportedComponent[]
  readonly declared: readonly DeclaredComponent[]
  readonly files: ResolvedFiles
}): readonly UsedComponent[] => {
  const byName = new Map(input.imported.map((each) => [each.name, each] as const))
  const locally = new Set(input.declared.flatMap((each) => (each.exported === null ? [each.name] : [])))
  return input.openings.flatMap((opening): readonly UsedComponent[] => {
    const name = rootTag(opening.tag)
    if (opening.source === null)
      return locally.has(name)
        ? [
            {
              name,
              exported: null,
              specifier: input.file,
              pkg: null,
              version: null,
              file: input.file,
              props: opening.props,
            },
          ]
        : []
    const known = byName.get(name)
    return [
      {
        name,
        exported: known?.exported ?? name,
        specifier: opening.source.specifier,
        pkg: opening.source.pkg,
        version: opening.source.version,
        file: input.files.get(opening.source.specifier) ?? null,
        props: opening.props,
      },
    ]
  })
}

export const readModuleComponents = (input: {
  readonly file: string
  readonly program: Program
  readonly nodes: readonly JSXOpeningElement[]
  readonly openings: readonly Opening[]
  readonly files: ResolvedFiles
}): ModuleComponents => {
  const imported = importedComponents(input.program, input.files)
  const declared = declaredComponents(input.program, input.nodes)
  return {
    file: input.file,
    declared,
    rendered: renderedNames(input.nodes),
    used: usedComponents({file: input.file, openings: input.openings, imported, declared, files: input.files}),
    imported,
    unresolved: unresolvedImports({file: input.file, imported}),
  }
}
