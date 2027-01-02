import type {ArgsSchema} from './args.js'

type DeclaredActions = Readonly<Record<string, ArgsSchema | null | undefined>>

type Api = Readonly<Record<string, unknown>>

type Method = (...args: unknown[]) => unknown

type ActionRow = {
  readonly action: string
  readonly method: string
  readonly args?: (args: readonly unknown[], api: Api) => unknown[]
  readonly run?: (call: Method, args: unknown[], api: Api) => unknown
}

type HeldKey = {
  readonly key: string
  readonly as?: string
  readonly change: `on${string}`
  readonly commit?: `on${string}`
}

type Primitive = {
  readonly name?: string
  readonly actions?: readonly ActionRow[]
  readonly held?: readonly HeldKey[]
}

type OptionKind = 'boolean' | 'number' | ((attribute: string | null) => unknown)

const isMethod = (value: unknown): value is Method => typeof value === 'function'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function readPanelId(api: Api, panel: unknown) {
  if (typeof panel !== 'number' || !isMethod(api.getPanels)) {
    return panel
  }
  const panels = api.getPanels()
  const found: unknown = Array.isArray(panels) ? panels[panel] : undefined
  return isRecord(found) && typeof found.id === 'string' ? found.id : panel
}

const byPanelId = ([panel, ...rest]: readonly unknown[], api: Api) => [readPanelId(api, panel), ...rest]

function hasPanel(api: Api, panel: unknown) {
  const panels = isMethod(api.getPanels) ? api.getPanels() : undefined
  return Array.isArray(panels) && panels.some((each: unknown) => isRecord(each) && each.id === panel)
}

const movesPanel =
  (collapsed: boolean) =>
  (call: Method, [panel, ...rest]: unknown[], api: Api) => {
    const isCollapsed = api.isPanelCollapsed
    if (!isMethod(isCollapsed) || !hasPanel(api, panel) || isCollapsed(panel) === collapsed) {
      return false
    }
    call(panel, ...rest)
    return isCollapsed(panel) === collapsed
  }

const withoutToken = ([token]: readonly unknown[], api: Api) => [
  Array.isArray(api.value) ? api.value.filter((value) => value !== token) : [],
]

const codeCharacters = ([code]: readonly unknown[]) => [typeof code === 'string' ? [...code] : code]

const same = (action: string): ActionRow => ({action, method: action})

const clear: ActionRow = {action: 'clear', method: 'clearValue'}

const primitives: Readonly<Partial<Record<string, Primitive>>> = {
  'radio-group': {name: 'radio'},
  'segment-group': {name: 'segmented-control'},
  'tags-input': {
    name: 'token-input',
    actions: [
      same('setValue'),
      {action: 'insert', method: 'addValue'},
      {action: 'removeToken', method: 'setValue', args: withoutToken},
      clear,
    ],
  },
  'pin-input': {
    name: 'otp-input',
    actions: [{action: 'setValue', method: 'setValue', args: codeCharacters}, clear],
  },
  splitter: {
    name: 'resizable',
    held: [{key: 'size', as: 'layout', change: 'onResize', commit: 'onResizeEnd'}],
    actions: [
      {action: 'setLayout', method: 'setSizes'},
      {action: 'collapse', method: 'collapsePanel', args: byPanelId, run: movesPanel(true)},
      {action: 'expand', method: 'expandPanel', args: byPanelId, run: movesPanel(false)},
      {action: 'isCollapsed', method: 'isPanelCollapsed', args: byPanelId},
    ],
  },
  'checkbox-group': {name: 'checkbox'},
  'password-input': {held: [{key: 'visible', change: 'onVisibleChange'}]},
  drawer: {held: [{key: 'snapPoint', change: 'onSnapPointChange'}]},
  'floating-panel': {held: [{key: 'size', change: 'onSizeChange', commit: 'onSizeChangeEnd'}]},
  select: {actions: [same('setOpen'), same('setValue'), clear]},
  editable: {actions: [same('setValue'), clear]},
  listbox: {actions: [same('setValue'), clear, same('selectAll')]},
  combobox: {
    held: [{key: 'inputValue', as: 'query', change: 'onInputValueChange'}],
    actions: [same('setOpen'), same('setValue'), clear, {action: 'setQuery', method: 'setInputValue'}],
  },
}

const checkedAttribute = (attribute: string | null) =>
  attribute === null ? undefined : attribute === 'indeterminate' ? 'indeterminate' : attribute !== 'false'

const layoutAttribute = (attribute: string | null) => attribute?.split(',').map(Number)

const optionKinds: Readonly<Partial<Record<string, Readonly<Record<string, OptionKind>>>>> = {
  checkbox: {checked: checkedAttribute},
  switch: {checked: 'boolean'},
  'password-input': {visible: 'boolean'},
  resizable: {layout: layoutAttribute},
}

function readPrimitiveOptions(component: string): Readonly<Record<string, OptionKind>> {
  return {open: 'boolean', ...optionKinds[component]}
}

function readPrimitiveHeld(name: string): readonly HeldKey[] {
  return primitives[name]?.held ?? []
}

function readPrimitiveName(name: string) {
  return primitives[name]?.name ?? name
}

function readPrimitiveActions(name: string, declared: DeclaredActions | readonly string[] | undefined) {
  const rows = primitives[name]?.actions
  if (!rows || !declared) {
    return declared
  }
  const renameOf = (method: string) => rows.find((row) => row.method === method)?.action ?? method
  if (!Array.isArray(declared)) {
    return Object.fromEntries(Object.entries(declared).map(([method, args]) => [renameOf(method), args]))
  }
  const renamed = rows.filter((row) => declared.includes(row.method)).map((row) => row.action)
  const kept = declared.filter((method) => !rows.some((row) => row.method === method))
  return [...renamed, ...kept]
}

function withPrimitiveActions(name: string, api: object): object {
  const rows = primitives[name]?.actions
  if (!rows) {
    return api
  }
  const own: Api = Object.fromEntries(Object.entries(api))
  const calls = rows.flatMap((row) => {
    const {action, method, args} = row
    const call = own[method]
    if (!isMethod(call)) {
      return []
    }
    const run = (...given: unknown[]) => {
      const passed = args ? args(given, own) : given
      return row.run ? row.run(call, passed, own) : call(...passed)
    }
    return [[action, run]]
  })
  const names = new Set(rows.map((row) => row.action))
  return Object.fromEntries([...calls, ...Object.entries(own).filter(([key]) => !names.has(key))])
}

export {readPrimitiveActions, readPrimitiveHeld, readPrimitiveName, readPrimitiveOptions, withPrimitiveActions}
