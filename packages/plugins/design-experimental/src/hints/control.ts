import {z} from 'zod'
import {RefSchema} from '../model/ref.js'
import type {DomNode, FomKind, FomNode} from '../model/nodes.js'

const BehaviourSchema = z.enum(['drag', 'arrow-keys', 'type', 'toggle', 'open-menu', 'select'])

export const ControlSchema = z.strictObject({
  kind: z.literal('control'),
  target: RefSchema,
  design: RefSchema,
  role: z.string().trim().min(1),
  behaviours: z.array(BehaviourSchema),
})

export type Control = z.infer<typeof ControlSchema>

type Behaviour = z.infer<typeof BehaviourSchema>

const NO_BEHAVIOUR: readonly Behaviour[] = []

const GENERIC_ROLE = 'generic'

const ROLE_OF_DESIGN_NAME: Readonly<Record<string, string>> = {
  nav: 'navigation',
  button: 'button',
  link: 'link',
  input: 'textbox',
  field: 'textbox',
  textbox: 'textbox',
  search: 'searchbox',
  slider: 'slider',
  checkbox: 'checkbox',
  radio: 'radio',
  switch: 'switch',
  toggle: 'switch',
  tab: 'tab',
  select: 'combobox',
  dropdown: 'combobox',
  combobox: 'combobox',
  menu: 'menu',
}

const ROLE_OF_TAG: Readonly<Record<string, string>> = {
  a: 'link',
  button: 'button',
  input: 'textbox',
  img: 'img',
  li: 'listitem',
  nav: 'navigation',
  ol: 'list',
  select: 'combobox',
  table: 'table',
  textarea: 'textbox',
  ul: 'list',
}

const BEHAVIOURS_OF_ROLE: Readonly<Record<string, readonly Behaviour[]>> = {
  checkbox: ['toggle'],
  combobox: ['type', 'open-menu', 'select'],
  menu: ['open-menu', 'select'],
  radio: ['select', 'arrow-keys'],
  searchbox: ['type'],
  slider: ['drag', 'arrow-keys'],
  switch: ['toggle'],
  tab: ['select', 'arrow-keys'],
  textbox: ['type'],
}

const STATES_A_CONTROL: readonly FomKind[] = ['frame', 'instance', 'component']

const TAG_ROLES: readonly string[] = Object.values(ROLE_OF_TAG)

export const ROLES_THE_PAGE_CAN_TAKE: readonly string[] = TAG_ROLES.filter((role, at) => TAG_ROLES.indexOf(role) === at)

export const readDesignRole = (node: FomNode): string | null => {
  if (!STATES_A_CONTROL.includes(node.kind)) return null
  return ROLE_OF_DESIGN_NAME[node.name.trim().toLowerCase()] ?? null
}

export const pageCouldTake = (input: {readonly role: string; readonly dom: DomNode}): boolean =>
  input.dom.role !== null || ROLES_THE_PAGE_CAN_TAKE.includes(input.role)

export const readPageRole = (dom: DomNode): string =>
  dom.role ?? ROLE_OF_TAG[dom.tag.trim().toLowerCase()] ?? GENERIC_ROLE

export const pageTakesTheRole = (input: {readonly role: string; readonly dom: DomNode}): boolean =>
  readPageRole(input.dom) === input.role ||
  input.dom.children.some((child) => pageTakesTheRole({role: input.role, dom: child}))

export const readBehaviours = (role: string): readonly Behaviour[] => BEHAVIOURS_OF_ROLE[role] ?? NO_BEHAVIOUR
