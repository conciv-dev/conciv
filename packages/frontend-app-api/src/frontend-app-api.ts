import type {ComponentProps, JSX} from 'solid-js'
import {createOpaqueType, type OpaqueType} from '@internal/frontend-app-api/opaque'
import type {GroupEntry, Grouper} from '@conciv/ui-kit-chat'
import type {
  ByteSize,
  Combobox,
  createListCollection,
  DataTableColumn,
  DataTableProps,
  DateTimeProps,
  Drawer,
  Format,
  HoverCard,
  SegmentGroup,
  Tabs,
  TagsInput,
  VirtualJsonTreeProps,
} from '@conciv/ui-kit-system'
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

export type InternalDrawerRootProps = ComponentProps<typeof Drawer.Root>
export type InternalDrawerPortalProps = ComponentProps<typeof Drawer.Portal>
export type InternalDrawerBackdropProps = ComponentProps<typeof Drawer.Backdrop>
export type InternalDrawerPositionerProps = ComponentProps<typeof Drawer.Positioner>
export type InternalDrawerContentProps = ComponentProps<typeof Drawer.Content>
export type InternalDrawerHeaderProps = ComponentProps<typeof Drawer.Header>
export type InternalDrawerTitleProps = ComponentProps<typeof Drawer.Title>
export type InternalDrawerCloseTriggerProps = ComponentProps<typeof Drawer.CloseTrigger>

export interface InternalDrawer {
  Root(props: InternalDrawerRootProps): JSX.Element
  Portal(props: InternalDrawerPortalProps): JSX.Element
  Backdrop(props: InternalDrawerBackdropProps): JSX.Element
  Positioner(props: InternalDrawerPositionerProps): JSX.Element
  Content(props: InternalDrawerContentProps): JSX.Element
  Header(props: InternalDrawerHeaderProps): JSX.Element
  Title(props: InternalDrawerTitleProps): JSX.Element
  CloseTrigger(props: InternalDrawerCloseTriggerProps): JSX.Element
}

export type InternalSegmentGroupRootProps = ComponentProps<typeof SegmentGroup.Root>
export type InternalSegmentGroupLabelProps = ComponentProps<typeof SegmentGroup.Label>
export type InternalSegmentGroupIndicatorProps = ComponentProps<typeof SegmentGroup.Indicator>
export type InternalSegmentGroupItemProps = ComponentProps<typeof SegmentGroup.Item>
export type InternalSegmentGroupItemTextProps = ComponentProps<typeof SegmentGroup.ItemText>
export type InternalSegmentGroupItemControlProps = ComponentProps<typeof SegmentGroup.ItemControl>
export type InternalSegmentGroupItemHiddenInputProps = ComponentProps<typeof SegmentGroup.ItemHiddenInput>

export interface InternalSegmentGroup {
  Root(props: InternalSegmentGroupRootProps): JSX.Element
  Label(props: InternalSegmentGroupLabelProps): JSX.Element
  Indicator(props: InternalSegmentGroupIndicatorProps): JSX.Element
  Item(props: InternalSegmentGroupItemProps): JSX.Element
  ItemText(props: InternalSegmentGroupItemTextProps): JSX.Element
  ItemControl(props: InternalSegmentGroupItemControlProps): JSX.Element
  ItemHiddenInput(props: InternalSegmentGroupItemHiddenInputProps): JSX.Element
}

interface InternalTabs {
  Root(props: ComponentProps<typeof Tabs.Root>): JSX.Element
  List(props: ComponentProps<typeof Tabs.List>): JSX.Element
  Trigger(props: ComponentProps<typeof Tabs.Trigger>): JSX.Element
  Content(props: ComponentProps<typeof Tabs.Content>): JSX.Element
  Indicator(props: ComponentProps<typeof Tabs.Indicator>): JSX.Element
}

export type InternalTagsInputProps = ComponentProps<typeof TagsInput>

export type InternalCombobox = Pick<
  typeof Combobox,
  | 'Root'
  | 'Label'
  | 'Control'
  | 'Input'
  | 'Trigger'
  | 'ClearTrigger'
  | 'Positioner'
  | 'Content'
  | 'List'
  | 'Empty'
  | 'ItemGroup'
  | 'ItemGroupLabel'
  | 'Item'
  | 'ItemText'
  | 'ItemIndicator'
> & {readonly createListCollection: typeof createListCollection}

export type InternalDataTableColumn<Row extends object> = DataTableColumn<Row>

export type InternalDataTableProps<Row extends object> = DataTableProps<Row>

export type InternalHoverCardProps = ComponentProps<typeof HoverCard>

export type InternalByteSizeProps = ComponentProps<typeof ByteSize>

export type InternalVirtualJsonTreeProps = VirtualJsonTreeProps

export type InternalFormat = Pick<typeof Format, 'Number' | 'RelativeTime' | 'Time'> & {
  DateTime(props: DateTimeProps): JSX.Element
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
  readonly Drawer: InternalDrawer
  DataTable<Row extends object>(props: InternalDataTableProps<Row>): JSX.Element
  readonly SegmentGroup: InternalSegmentGroup
  readonly Tabs: InternalTabs
  TagsInput(props: InternalTagsInputProps): JSX.Element
  readonly Combobox: InternalCombobox
  HoverCard(props: InternalHoverCardProps): JSX.Element
  VirtualJsonTree(props: InternalVirtualJsonTreeProps): JSX.Element
  ByteSize(props: InternalByteSizeProps): JSX.Element
  readonly Format: InternalFormat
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
