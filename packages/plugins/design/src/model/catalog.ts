import {Schema} from 'effect'

export const PropSketch = Schema.Struct({
  name: Schema.String,
  type: Schema.String.annotate({description: 'the declared type as written'}),
  required: Schema.Boolean,
  values: Schema.Array(Schema.String).annotate({
    description: 'the literal members when the type is a union of literals, the variants',
  }),
})
export type PropSketch = typeof PropSketch.Type

export const SEE_FILE = 'see file'

export const ComponentSite = Schema.Struct({file: Schema.String, line: Schema.Int})
export type ComponentSite = typeof ComponentSite.Type

export const Component = Schema.Struct({
  id: Schema.String.annotate({
    description: 'sha256 of the project-relative file and export name, or of package@version and export name',
  }),
  names: Schema.Array(Schema.String).annotate({
    description: 'every name the defining module exports it under, the first is its own',
  }),
  file: Schema.String.annotate({description: 'path of the defining module, relative to the project root'}),
  pkg: Schema.NullOr(Schema.String).annotate({
    description: 'the package a project file imports it from, null for the project own files',
  }),
  version: Schema.NullOr(Schema.String).annotate({description: 'the installed version, for a dependency only'}),
  specifier: Schema.String.annotate({description: 'the import path a project file writes'}),
  renders: Schema.Boolean,
  framework: Schema.NullOr(Schema.String).annotate({
    description: 'the framework whose markup it renders, null when none',
  }),
  sentence: Schema.NullOr(Schema.String),
  props: Schema.Union([Schema.Array(PropSketch), Schema.Literal(SEE_FILE)]),
  usage: Schema.NullOr(Schema.String).annotate({description: 'the shortest story or call site that renders it'}),
  story: Schema.NullOr(Schema.String).annotate({description: 'path of its stories file, relative to the project root'}),
  lines: Schema.Struct({start: Schema.Int, end: Schema.Int}).annotate({
    description: 'the 1-based lines of the defining statement',
  }),
  sites: Schema.Array(ComponentSite).annotate({
    description: 'where the walked modules render it: the file relative to the project root and the 1-based line',
  }),
})
export type Component = typeof Component.Type

export const ModuleEdge = Schema.Struct({from: Schema.String, to: Schema.String})
export type ModuleEdge = typeof ModuleEdge.Type

export const Scan = Schema.Struct({
  modules: Schema.Array(Schema.String),
  edges: Schema.Array(ModuleEdge),
  components: Schema.Array(Component),
  unreadable: Schema.Array(Schema.String).annotate({
    description: 'paths of the vite configs that failed to load, relative to the project root',
  }),
})
export type Scan = typeof Scan.Type

export const Tier = Schema.Literals(['kit', 'app', 'other'])
export type Tier = typeof Tier.Type

export const Flag = Schema.Literals(['prefer', 'do-not-use'])
export type Flag = typeof Flag.Type

export type Counted = Component & {readonly imports: number; readonly previewError: string | null}

export const Ranked = Schema.Struct({
  ...Component.fields,
  imports: Schema.Int,
  previewError: Schema.NullOr(Schema.String),
  rank: Schema.Int,
  onPage: Schema.Int,
  tier: Tier,
  flag: Schema.NullOr(Flag),
})
export type Ranked = typeof Ranked.Type

export const NodeRef = Schema.Struct({
  session: Schema.String,
  frames: Schema.String,
  round: Schema.Int,
  node: Schema.String,
  source: Schema.String,
})
export type NodeRef = typeof NodeRef.Type

export const Hint = Schema.Struct({component: Schema.String, specifier: Schema.String, confidence: Schema.Finite})
export type Hint = typeof Hint.Type

export const Scheme = Schema.Literals(['light', 'dark'])
export type Scheme = typeof Scheme.Type

export const Token = Schema.Struct({
  name: Schema.String.annotate({description: 'the custom property, dashes included'}),
  value: Schema.String.annotate({description: 'the declared value for its scheme'}),
  scheme: Schema.Literals(['light', 'dark', 'any']),
  source: Schema.String.annotate({description: 'the stylesheet that declares it'}),
})
export type Token = typeof Token.Type
