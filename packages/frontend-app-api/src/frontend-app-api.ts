import type {ComponentProps, JSX} from 'solid-js'
import {createOpaqueType, type OpaqueType} from '@internal/frontend-app-api/opaque'
import type {GroupEntry, Grouper} from '@conciv/ui-kit-chat'
import type {Drawer, Tabs} from '@conciv/ui-kit-system'
import type {BrowserEngineConnection, PageSource} from '@conciv/client'
import type {Engine} from '@conciv/protocol/widget'
import {
  Registry,
  type IconName,
  type NoteCard as PublicNoteCard,
  type NoteCardProps,
  type ToolProps,
  type Ui,
} from '@conciv/frontend-plugin-api'

export interface InternalBasicToolProps extends ToolProps {
  readonly icon?: IconName
  readonly title: string
  readonly subtitle?: string
  readonly subtitleTone?: 'default' | 'muted' | 'warning' | 'danger'
  readonly failed?: boolean
  readonly expandable?: boolean
  readonly openWhileRunning?: boolean
  readonly children?: JSX.Element
}

export interface InternalErrorMessageProps {
  readonly message: string
  readonly label?: string
}

export interface InternalTruncatedTextProps {
  readonly text: string
  readonly class?: string
}

export interface InternalStatusDotProps {
  readonly tone: 'neutral' | 'success' | 'warning' | 'danger' | 'running'
}

export interface InternalJsonProps {
  readonly value: unknown
}

export interface InternalImageProps {
  readonly src: string
  readonly alt: string
}

export interface InternalCopyButtonProps {
  readonly text: string
  readonly label: string
  readonly onCopied?: () => void
}

export interface InternalCollapsibleProps {
  readonly trigger: string
  readonly children: JSX.Element
  readonly defaultOpen?: boolean
}

type OmitEach<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

export type InternalDrawerProps = OmitEach<ComponentProps<typeof Drawer>, 'modal'>

export interface InternalTabsItem<T extends string = string> {
  readonly value: T
  readonly label: string
  readonly content: () => JSX.Element
}

export interface InternalTabsProps<T extends string = string> extends Omit<
  ComponentProps<typeof Tabs.Root>,
  'value' | 'onValueChange' | 'children'
> {
  readonly label: string
  readonly value: T
  readonly onValueChange: (value: T) => void
  readonly tabs: readonly InternalTabsItem<T>[]
}

export interface InternalTreeViewProps<Row> {
  readonly label: string
  readonly rows: readonly Row[]
  readonly readKey: (row: Row) => string
  readonly readChildren: (row: Row) => readonly Row[]
  readonly readText?: (row: Row) => string
  readonly children: (row: Row) => JSX.Element
  readonly rowSize?: number
  readonly expandedValue?: readonly string[]
  readonly onExpandedChange?: (value: string[]) => void
  readonly selectedValue?: readonly string[]
  readonly onSelectionChange?: (value: string[]) => void
  readonly onRowEnter?: (row: Row) => void
  readonly onRowLeave?: (row: Row) => void
  readonly class?: string
}

export type MentionItem = {id: string; label: string}

export type MentionSegment = {type: 'text'; text: string} | {type: 'mention'; id: string; label: string}

export type MentionFieldApi = {focus: () => void; clear: () => void; submit: () => void; element: HTMLElement}

export interface InternalMentionFieldProps {
  items: (query: string) => MentionItem[]
  onSubmit: (segments: MentionSegment[]) => void
  onReady?: (api: MentionFieldApi) => void
  onEmptyChange?: (empty: boolean) => void
  placeholder?: string
  readonly ariaLabel: string
  class?: string
}

interface InternalUiMembers {
  BasicTool(props: InternalBasicToolProps): JSX.Element
  ErrorMessage(props: InternalErrorMessageProps): JSX.Element
  TruncatedText(props: InternalTruncatedTextProps): JSX.Element
  StatusDot(props: InternalStatusDotProps): JSX.Element
  Json(props: InternalJsonProps): JSX.Element
  Image(props: InternalImageProps): JSX.Element
  MentionField(props: InternalMentionFieldProps): JSX.Element
  CopyButton(props: InternalCopyButtonProps): JSX.Element
  Collapsible(props: InternalCollapsibleProps): JSX.Element
  Drawer(props: InternalDrawerProps): JSX.Element
  Tabs<T extends string>(props: InternalTabsProps<T>): JSX.Element
  TreeView<Row>(props: InternalTreeViewProps<Row>): JSX.Element
}

type OpaqueUiShape = {
  public: Ui & {readonly $$type: '@conciv/Ui'}
  versions: InternalUiMembers & {readonly version: 'v1'}
}

export type InternalUi = OpaqueUiShape['public'] & OpaqueUiShape['versions']

export const OpaqueUi: OpaqueType<OpaqueUiShape> = createOpaqueType<OpaqueUiShape>({
  type: '@conciv/Ui',
  versions: ['v1'],
})

type OpaqueEngineShape = {
  public: Engine
  versions: {
    readonly version: 'v1'
    readonly connect: (page: PageSource) => BrowserEngineConnection
    readonly apiBase: string
  }
}

export const OpaqueEngine: OpaqueType<OpaqueEngineShape> = createOpaqueType<OpaqueEngineShape>({
  type: '@conciv/Engine',
  versions: ['v1'],
})

export interface InternalNoteCard {
  readonly origins: readonly string[]
  render(props: NoteCardProps): JSX.Element | undefined
}

type OpaqueNoteCardShape = {
  public: PublicNoteCard
  versions: Registry<InternalNoteCard> & {readonly version: 'v1'}
}

export const OpaqueNoteCard: OpaqueType<OpaqueNoteCardShape> = createOpaqueType<OpaqueNoteCardShape>({
  type: '@conciv/NoteCard',
  versions: ['v1'],
})

export const NoteCard: PublicNoteCard = OpaqueNoteCard.createInstance('v1', Registry.define('note-card'))

export interface ToolGroup {
  readonly entry: GroupEntry
  createGrouper(): Grouper
}
