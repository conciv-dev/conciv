import {children, createMemo, createUniqueId, For, mergeProps, onCleanup, Show, splitProps, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {
  createKeyed,
  type Ui,
  type UiIconProps,
  type UiMenuCheckbox,
  type UiMenuItem,
  type UiMenuRadioGroup,
  type UiMenuSubProps,
} from '@conciv/frontend-plugin-api'
import {OpaqueUi, type InternalStatusDotProps, type InternalTreeViewProps} from '../frontend-app-api.js'
import {Icon as KitIcon, Markdown} from '@conciv/ui-kit-chat'
import {
  BasicTool,
  Chip,
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  ErrorBlock,
  JsonTree,
  ResultImage,
  StatusVisual,
} from '@conciv/ui-kit-chat/tools'
import {MentionField} from '@conciv/ui-kit-tap'
import {isPlainObject} from 'es-toolkit'
import {
  Avatar,
  Button,
  Callout,
  ClipboardCopyButton,
  Collapsible,
  createListCollection,
  Dialog,
  Drawer,
  Empty,
  Kbd,
  LIST_PANEL_ITEM,
  Loader,
  Menu,
  NumberInput,
  Popover,
  RelativeTime,
  FormatNumber,
  SegmentGroup,
  Select,
  StatusDot,
  Switch,
  Tabs,
  TextField,
  Tooltip,
  TreeView,
  TruncatedText,
  cn,
  createTreeCollection,
  createVirtualTreeRows,
  useTreeView,
  type ButtonSize,
  type StatusDotTone,
  type ButtonVariant,
  type LoaderSize,
} from '@conciv/ui-kit-system'
import {ActionRow, Group, SettingsHeader} from './settings-layout'
import {LoadingState} from './plugin-loader'
import {useLayers} from '../lib/layers'

const loaderIndicatorSize = {small: 'size-3.5', normal: 'size-4', large: 'size-5'}

const loaderSize: Record<'small' | 'normal' | 'large', LoaderSize> = {small: 'sm', normal: 'md', large: 'lg'}

const buttonVariant: Record<
  'neutral' | 'contrast' | 'ghost' | 'ghost-muted' | 'danger',
  {variant: ButtonVariant; class: string}
> = {
  neutral: {variant: 'outline', class: ''},
  contrast: {variant: 'solid', class: ''},
  ghost: {variant: 'plain', class: 'color-base hover:bg-active'},
  'ghost-muted': {variant: 'ghost', class: ''},
  danger: {variant: 'danger', class: ''},
}

const buttonSize: Record<'small' | 'normal' | 'large', ButtonSize> = {small: 'sm', normal: 'md', large: 'lg'}

const iconButtonSize: Record<'small' | 'normal' | 'large', ButtonSize> = {
  small: 'icon-sm',
  normal: 'icon',
  large: 'icon-lg',
}

const ICON_BUTTON_PRESSED = 'aria-pressed:bg-active aria-pressed:color-base'

const dialogSize: Record<'fit' | 'normal' | 'large' | 'x-large', 'md' | 'lg' | 'xl'> = {
  fit: 'md',
  normal: 'md',
  large: 'lg',
  'x-large': 'xl',
}

const MENU_ITEM = `${LIST_PANEL_ITEM} data-highlighted:bg-active data-highlighted:color-base data-disabled:opacity-50 data-disabled:cursor-not-allowed`

const MUTED_ICON = 'shrink-0 color-faint'

const MENU_CONTENT = 'w-max max-w-viewport-inset'

const COLLAPSIBLE_TRIGGER =
  'text-sm leading-inherit color-faint w-fit cursor-pointer focus-ring trans-color-bg hover:color-muted'

const TREE_VIEW = 'overflow-auto'

const TREE_ROOT_KEY = 'conciv:tree-root'

const NO_ROW = -1

type TreeHost<Row> = {readonly key: string; readonly row: Row | undefined}

type TreeLine<Row> = {readonly generation: object; readonly key: string; readonly row: Row}

function readLine<Row>(generation: object, host: TreeHost<Row>): TreeLine<Row> | undefined {
  return host.row === undefined ? undefined : {generation, key: host.key, row: host.row}
}

function sameLine<Row>(previous: TreeLine<Row> | undefined, next: TreeLine<Row> | undefined): boolean {
  return previous?.generation === next?.generation && previous?.key === next?.key
}

const subtitleTone = {
  default: '',
  muted: 'color-faint',
  warning: 'color-warning',
  danger: 'color-error',
}

const stillDot: Record<InternalStatusDotProps['tone'], StatusDotTone | undefined> = {
  neutral: 'idle',
  success: 'success',
  warning: 'warn',
  danger: 'danger',
  running: undefined,
}

const publicUi: Ui = {
  Icon,
  Button: (props) => (
    <Button
      type={props.type ?? 'button'}
      variant={buttonVariant[props.variant ?? 'neutral'].variant}
      size={buttonSize[props.size ?? 'normal']}
      disabled={props.disabled || props.busy}
      aria-busy={props.busy || undefined}
      autofocus={props.autofocus}
      class={`${buttonVariant[props.variant ?? 'neutral'].class} ${props.class ?? ''}`}
      onClick={(event: MouseEvent) => props.onClick?.(event)}
    >
      <Show when={props.busy} fallback={<Show when={props.icon}>{(icon) => <Icon name={icon()} />}</Show>}>
        <Busy />
      </Show>
      {props.children}
    </Button>
  ),
  IconButton: (props) => (
    <Button
      type="button"
      variant={buttonVariant[props.variant ?? 'ghost-muted'].variant}
      size={iconButtonSize[props.size ?? 'normal']}
      disabled={props.disabled || props.busy}
      aria-label={props.label}
      aria-pressed={props.pressed}
      aria-busy={props.busy || undefined}
      class={`${buttonVariant[props.variant ?? 'ghost-muted'].class} ${ICON_BUTTON_PRESSED} ${props.class ?? ''}`}
      onClick={(event: MouseEvent) => props.onClick?.(event)}
    >
      <Show when={props.busy} fallback={<Icon name={props.icon} />}>
        <Busy />
      </Show>
    </Button>
  ),
  Tooltip: (props) => (
    <span class="contents">
      <Tooltip.Root positioning={{placement: props.placement ?? 'top'}}>
        <Tooltip.Trigger asChild={(triggerProps) => <span {...triggerProps()}>{props.children}</span>} />
        <Tooltip.Content>
          <span class="flex items-center gap-2">
            <span>{props.value}</span>
            <Show when={props.keys?.length}>
              <Keys keys={props.keys ?? []} />
            </Show>
          </span>
        </Tooltip.Content>
      </Tooltip.Root>
    </span>
  ),
  Menu: (props) => (
    <Menu.Root positioning={{placement: props.placement ?? 'bottom-end', gutter: 4}}>
      <Show
        when={props.trigger === 'button'}
        fallback={
          <Menu.Trigger
            asChild={(triggerProps) => (
              <Button
                {...triggerProps()}
                variant={buttonVariant['ghost-muted'].variant}
                size="icon"
                disabled={props.disabled}
                aria-label={props.label}
              >
                <Icon name={props.icon ?? 'ellipsis'} />
              </Button>
            )}
          />
        }
      >
        <Menu.Trigger
          asChild={(triggerProps) => (
            <Button {...triggerProps()} variant="outline" size="md" disabled={props.disabled}>
              <Show when={props.icon}>{(icon) => <Icon name={icon()} />}</Show>
              {props.label}
            </Button>
          )}
        />
      </Show>
      <Menu.Positioner>
        <Menu.Content class={MENU_CONTENT}>
          <For each={props.items} fallback={<MenuItem label="Nothing here" disabled onSelect={() => undefined} />}>
            {(entry) => {
              if (entry.type === 'separator') return <Menu.Separator />

              if (entry.type === 'group')
                return (
                  <Menu.ItemGroup>
                    <Menu.ItemGroupLabel>{entry.label}</Menu.ItemGroupLabel>
                    <For each={entry.items}>{(item) => <MenuItem {...item} />}</For>
                  </Menu.ItemGroup>
                )

              if (entry.type === 'radio-group') return <MenuRadioGroup {...entry} />

              if (entry.type === 'checkbox') return <MenuCheckbox {...entry} />

              return <MenuItem {...entry} />
            }}
          </For>
        </Menu.Content>
      </Menu.Positioner>
    </Menu.Root>
  ),
  MenuItem,
  MenuSeparator: () => <Menu.Separator />,
  MenuGroup: (props) => (
    <Menu.ItemGroup>
      <Menu.ItemGroupLabel>{props.label}</Menu.ItemGroupLabel>
      {props.children}
    </Menu.ItemGroup>
  ),
  MenuSub: (props) => (
    <Show
      when={!props.disabled}
      fallback={
        <Menu.Item value={createUniqueId()} disabled>
          <SubTriggerBody icon={props.icon} label={props.label} />
        </Menu.Item>
      }
    >
      <Menu.Root
        positioning={{placement: 'right-start', gutter: 4, overflowPadding: 16, overlap: true}}
        onOpenChange={(details) => props.onOpenChange?.(details.open)}
      >
        <Menu.TriggerItem class={MENU_ITEM}>
          <SubTriggerBody icon={props.icon} label={props.label} />
        </Menu.TriggerItem>
        <Menu.Positioner>
          <Menu.Content class={MENU_CONTENT} aria-label={props.label}>
            {props.children}
          </Menu.Content>
        </Menu.Positioner>
      </Menu.Root>
    </Show>
  ),
  Loader: (props) => (
    <Loader.Root size={loaderSize[props.size ?? 'normal']} bare class={props.class}>
      <Loader.Indicator class={loaderIndicatorSize[props.size ?? 'normal']} />
    </Loader.Root>
  ),
  Dialog: (props) => {
    const footer = children(() => props.footer)

    return (
      <Dialog.Content size={dialogSize[props.size ?? 'fit']}>
        <Dialog.Header>
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <Dialog.Title>{props.title}</Dialog.Title>
            <Show when={props.description}>
              <Dialog.Description class="text-xs color-muted">{props.description}</Dialog.Description>
            </Show>
          </div>
          <Show when={props.closable !== false}>
            <Dialog.CloseTrigger />
          </Show>
        </Dialog.Header>
        <Dialog.Body>{props.children}</Dialog.Body>
        <Show when={footer()}>
          <Dialog.Footer>{footer()}</Dialog.Footer>
        </Show>
      </Dialog.Content>
    )
  },
  Popover: (props) => (
    <Popover.Root
      open={props.open}
      onOpenChange={(details) => props.onOpenChange(details.open)}
      modal={false}
      portalled={false}
      positioning={{
        placement: 'right-start',
        flip: ['left-start', 'bottom-start', 'top-start'],
        gutter: 8,
        getAnchorElement: () => props.anchor() ?? null,
      }}
      persistentElements={[() => props.anchor() ?? null]}
      initialFocusEl={() => props.initialFocus?.() ?? null}
      finalFocusEl={() => props.anchor() ?? null}
    >
      <Show when={props.open}>
        <OpenLayer />
      </Show>
      <Popover.Positioner>
        <Popover.Content aria-label={props.label} class="p-4">
          {props.children}
        </Popover.Content>
      </Popover.Positioner>
    </Popover.Root>
  ),
  RelativeTime: (props) => <RelativeTime value={props.value} />,
  FormatNumber: (props) => <FormatNumber {...props} />,
  Avatar: (props) => (
    <Avatar.Root role="img" aria-label={props.name}>
      <Show when={props.src}>{(src) => <Avatar.Image src={src()} alt={props.name} />}</Show>
      <Avatar.Fallback>{initials(props.name)}</Avatar.Fallback>
    </Avatar.Root>
  ),
  Switch: (props) => (
    <Switch.Root
      checked={props.checked}
      onCheckedChange={(details) => props.onChange(details.checked)}
      disabled={props.disabled}
    >
      <span class="flex min-w-0 flex-col gap-0.5">
        <Switch.Label class={props.hideLabel ? 'sr-only' : ''}>{props.label}</Switch.Label>
        <Show when={props.description}>
          <span class="text-xs color-faint">{props.description}</span>
        </Show>
      </span>
      <Switch.Control>
        <Switch.Thumb />
      </Switch.Control>
      <Switch.HiddenInput />
    </Switch.Root>
  ),
  SegmentGroup: (props) => (
    <SegmentGroup.Root
      value={props.value}
      onValueChange={(details) => {
        if (details.value !== null) props.onChange(details.value)
      }}
      disabled={props.disabled}
      aria-label={props.label}
    >
      <SegmentGroup.Indicator />
      <For each={props.items}>
        {(item) => (
          <SegmentGroup.Item value={item.value}>
            <SegmentGroup.ItemText>
              <Show when={item.icon}>{(icon) => <Icon name={icon()} />}</Show>
              {item.label}
            </SegmentGroup.ItemText>
            <SegmentGroup.ItemHiddenInput />
          </SegmentGroup.Item>
        )}
      </For>
    </SegmentGroup.Root>
  ),
  TextInput: (props) => (
    <TextField
      type={props.type ?? 'text'}
      size={props.size === 'large' ? 'lg' : 'md'}
      value={props.value}
      placeholder={props.placeholder}
      aria-label={props.label}
      disabled={props.disabled}
      aria-invalid={props.invalid || undefined}
      autofocus={props.autofocus}
      class={props.class}
      onInput={(event) => props.onInput(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.isComposing || !props.onSubmit) return
        event.preventDefault()
        props.onSubmit(event.currentTarget.value)
      }}
    />
  ),
  NumberInput: (props) => (
    <NumberInput
      value={props.value}
      onValueChange={(value) => props.onChange(value)}
      onValueCommit={(value) => props.onCommit?.(value)}
      min={props.min}
      max={props.max}
      step={props.step}
      unit={props.unit}
      aria-label={props.label}
      disabled={props.disabled}
      invalid={props.invalid}
      class={props.class}
    />
  ),
  Select: (props) => (
    <Select.Root
      collection={createListCollection({items: [...props.options]})}
      value={props.value === undefined ? [] : [props.value]}
      disabled={props.disabled || props.options.length === 0}
      invalid={props.invalid}
      positioning={{placement: props.placement ?? 'bottom-end', gutter: 6}}
      class={props.class}
      onValueChange={(details) => {
        const option = details.items.at(0)
        if (option) props.onChange(option.value)
      }}
    >
      <Select.Control>
        <Select.Trigger aria-label={props.label}>
          <Select.ValueText placeholder={props.options.length === 0 ? 'No options' : props.placeholder} />
          <Select.Indicator>
            <Icon name="chevron-down" class={MUTED_ICON} />
          </Select.Indicator>
        </Select.Trigger>
      </Select.Control>
      <Select.Positioner>
        <Select.Content>
          <For each={props.options}>
            {(option) => (
              <Select.Item item={option}>
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator>
                  <Icon name="check" />
                </Select.ItemIndicator>
              </Select.Item>
            )}
          </For>
        </Select.Content>
      </Select.Positioner>
      <Select.HiddenSelect />
    </Select.Root>
  ),
  Chip: (props) => (
    <Chip
      kind="pill"
      value={props.value}
      tone={props.tone}
      tooltip={props.tooltip}
      compact={props.compact}
      class={props.class}
    />
  ),
  Callout: (props) => (
    <Callout.Root tone={props.tone} class={props.class}>
      <Callout.Icon>{props.icon}</Callout.Icon>
      <Callout.Title>{props.title}</Callout.Title>
      <Show when={props.children}>
        <Callout.Description>{props.children}</Callout.Description>
      </Show>
    </Callout.Root>
  ),
  Empty: (props) => (
    <Empty.Root class={props.class}>
      <Empty.Header>
        <Show when={props.icon}>
          <Empty.Media variant="icon">{props.icon}</Empty.Media>
        </Show>
        <Empty.Title>{props.title}</Empty.Title>
        <Show when={props.description}>
          <Empty.Description>{props.description}</Empty.Description>
        </Show>
      </Empty.Header>
      <Show when={props.children}>
        <Empty.Content>{props.children}</Empty.Content>
      </Show>
    </Empty.Root>
  ),
  Loading: (props) => <LoadingState title={props.title} />,
  Keybind: (props) => (
    <Show when={props.keys.length > 0}>
      <Keys keys={props.keys} class={props.class} />
    </Show>
  ),
  Markdown: (props) => (
    <div class={props.class}>
      <Markdown content={props.text} />
    </div>
  ),
  Code: (props) => (
    <div class={props.class}>
      <Markdown content={fence(props.content, props.language)} />
    </div>
  ),
  SettingsLayout: (props) => (
    <>
      <SettingsHeader title={props.title} description={props.description} actions={props.actions} />
      <div class="flex flex-col gap-3">{props.children}</div>
    </>
  ),
  SettingsSection: (props) => (
    <Group title={props.title} footer={props.footer}>
      {props.children}
    </Group>
  ),
  SettingsRow: (props) => (
    <ActionRow id={props.id} label={props.title} hint={props.description}>
      {props.children}
    </ActionRow>
  ),
}

export const ui = OpaqueUi.createInstance('v1', {
  ...publicUi,
  BasicTool: (props) => {
    const [local, tool] = splitProps(props, [
      'title',
      'subtitle',
      'subtitleTone',
      'failed',
      'expandable',
      'openWhileRunning',
      'children',
    ])

    return (
      <BasicTool
        {...tool}
        status={local.failed ? 'error' : tool.status}
        trigger={{
          title: local.title,
          subtitle: local.subtitle,
          subtitleClass: subtitleTone[local.subtitleTone ?? 'default'],
        }}
        hasContent={local.expandable ?? false}
        allowOpenWhilePending={local.openWhileRunning}
      >
        {local.children}
      </BasicTool>
    )
  },
  ErrorMessage: (props) => <ErrorBlock message={props.message} label={props.label} />,
  TruncatedText: (props) => <TruncatedText text={props.text} class={props.class} />,
  StatusDot: (props) => (
    <Show when={stillDot[props.tone]} fallback={<StatusVisual status="running" form="dot" />}>
      {(tone) => <StatusDot tone={tone()} />}
    </Show>
  ),
  Json: (props) => (
    <Show
      when={treeable(props.value)}
      fallback={
        <CodeBlock size="xs" label="value.json" text={JSON.stringify(props.value, null, 2) ?? 'undefined'}>
          <CodeBlockActions>
            <CodeBlockCopyButton />
          </CodeBlockActions>
          <CodeBlockContent
            file={{name: 'value.json', lang: 'json', contents: JSON.stringify(props.value, null, 2) ?? 'undefined'}}
          />
        </CodeBlock>
      }
    >
      {(value) => <JsonTree data={value()} />}
    </Show>
  ),
  Image: (props) => <ResultImage src={props.src} alt={props.alt} />,
  MentionField: (props) => <MentionField {...props} />,
  CopyButton: (props) => (
    <ClipboardCopyButton text={props.text} tooltips={{idle: props.label}} onCopied={() => props.onCopied?.()} />
  ),
  Collapsible: (props) => (
    <Collapsible.Root defaultOpen={props.defaultOpen}>
      <Collapsible.Trigger class={COLLAPSIBLE_TRIGGER}>{props.trigger}</Collapsible.Trigger>
      <Collapsible.Content>{props.children}</Collapsible.Content>
    </Collapsible.Root>
  ),
  Drawer: (props) => (
    <>
      <Show when={props.open}>
        <OpenLayer />
      </Show>
      <Drawer trapFocus {...props} modal={props.contained !== true} />
    </>
  ),
  TreeView: PluginTreeView,
  Tabs: (props) => {
    const [local, kit] = splitProps(props, ['label', 'value', 'onValueChange', 'tabs'])
    const root = mergeProps({class: 'flex flex-1 flex-col min-h-0', lazyMount: true, unmountOnExit: true}, kit)

    return (
      <Tabs.Root
        {...root}
        value={local.value}
        onValueChange={(details) => {
          const picked = local.tabs.find((tab) => tab.value === details.value)
          if (picked !== undefined) local.onValueChange(picked.value)
        }}
      >
        <Tabs.List aria-label={local.label}>
          <For each={local.tabs}>{(tab) => <Tabs.Trigger value={tab.value}>{tab.label}</Tabs.Trigger>}</For>
          <Tabs.Indicator />
        </Tabs.List>
        <For each={local.tabs}>
          {(tab) => (
            <Tabs.Content class="flex flex-1 flex-col min-h-0" value={tab.value}>
              {tab.content()}
            </Tabs.Content>
          )}
        </For>
      </Tabs.Root>
    )
  },
})

function PluginTreeView<Row>(props: InternalTreeViewProps<Row>): JSX.Element {
  let scrollToRow: ((index: number) => void) | undefined
  const collection = createMemo(() =>
    createTreeCollection<TreeHost<Row>>({
      rootNode: {key: TREE_ROOT_KEY, row: undefined},
      nodeToValue: (node) => node.key,
      nodeToString: (node) => (node.row === undefined ? node.key : (props.readText?.(node.row) ?? node.key)),
      nodeToChildren: (node) =>
        (node.row === undefined ? props.rows : props.readChildren(node.row)).map((row) => ({
          key: props.readKey(row),
          row,
        })),
    }),
  )
  const [focused, setFocused] = createStore<{value: string | null}>({value: null})
  const translations = createMemo(() => ({treeLabel: props.label}))
  const expandedValue = createMemo(() => (props.expandedValue === undefined ? undefined : [...props.expandedValue]))
  const selectedValue = createMemo(() => (props.selectedValue === undefined ? undefined : [...props.selectedValue]))
  const tree = useTreeView<TreeHost<Row>>({
    get collection() {
      return collection()
    },
    get translations() {
      return translations()
    },
    get expandedValue() {
      return expandedValue()
    },
    get selectedValue() {
      return selectedValue()
    },
    get focusedValue() {
      return focused.value
    },
    onFocusChange: (details) => setFocused('value', details.focusedValue),
    onExpandedChange: (details) => props.onExpandedChange?.(details.expandedValue),
    onSelectionChange: (details) => props.onSelectionChange?.(details.selectedValue),
    scrollToIndexFn: (details) => scrollToRow?.(details.index),
  })
  const visibleNodes = createMemo(() => tree().getVisibleNodes())
  const virtual = createVirtualTreeRows(
    () => visibleNodes().length,
    () => props.rowSize,
  )
  scrollToRow = virtual.scrollToIndex
  const selectedRow = createMemo(() => {
    const [value] = tree().selectedValue
    if (value === undefined) return undefined
    const index = visibleNodes().findIndex((visible) => visible.node.key === value)
    return index === NO_ROW ? undefined : {value, index}
  })

  createKeyed(
    selectedRow,
    (row) => {
      setFocused('value', row.value)
      virtual.scrollToIndex(row.index)
    },
    {equals: (previous, next) => previous.value === next.value && previous.index === next.index},
  )

  return (
    <TreeView.RootProvider value={tree}>
      <TreeView.Tree ref={virtual.setScroller} class={cn(TREE_VIEW, props.class)}>
        <div role="presentation" style={{position: 'relative', 'min-block-size': `${virtual.totalSize()}px`}}>
          <For each={virtual.rows()}>
            {(item) => (
              <Show when={visibleNodes()[item.index]}>
                {(visible) => {
                  const line = createMemo(() => readLine(collection(), visible().node), undefined, {equals: sameLine})

                  return (
                    <div role="presentation" ref={item.measure} style={item.style}>
                      <TreeView.NodeProvider node={visible().node} indexPath={visible().indexPath}>
                        <Show when={line()}>
                          {(found) => (
                            <TreeRow
                              row={found().row}
                              render={props.children}
                              onEnter={props.onRowEnter}
                              onLeave={props.onRowLeave}
                            />
                          )}
                        </Show>
                      </TreeView.NodeProvider>
                    </div>
                  )
                }}
              </Show>
            )}
          </For>
        </div>
      </TreeView.Tree>
    </TreeView.RootProvider>
  )
}

function TreeRow<Row>(props: {
  readonly row: Row
  readonly render: (row: Row) => JSX.Element
  readonly onEnter?: (row: Row) => void
  readonly onLeave?: (row: Row) => void
}): JSX.Element {
  return (
    <TreeView.NodeContext>
      {(state) => (
        <Show
          when={state().isBranch}
          fallback={
            <TreeView.Item
              onMouseEnter={() => props.onEnter?.(props.row)}
              onMouseLeave={() => props.onLeave?.(props.row)}
            >
              <TreeView.ItemText>{props.render(props.row)}</TreeView.ItemText>
            </TreeView.Item>
          }
        >
          <TreeView.Branch>
            <TreeView.BranchControl
              onMouseEnter={() => props.onEnter?.(props.row)}
              onMouseLeave={() => props.onLeave?.(props.row)}
            >
              <TreeView.BranchIndicator>
                <Icon name="chevron-right" />
              </TreeView.BranchIndicator>
              <TreeView.BranchText>{props.render(props.row)}</TreeView.BranchText>
            </TreeView.BranchControl>
          </TreeView.Branch>
        </Show>
      )}
    </TreeView.NodeContext>
  )
}

function treeable(value: unknown): object | undefined {
  return Array.isArray(value) || isPlainObject(value) ? value : undefined
}

function Icon(props: UiIconProps): JSX.Element {
  return <KitIcon name={props.name} class={`shrink-0 ${props.class ?? ''}`} />
}

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join('')
    .toUpperCase()
}

function OpenLayer(): JSX.Element {
  onCleanup(useLayers().register(() => true, false))

  return null
}

function Busy(): JSX.Element {
  return (
    <Loader.Root size="sm" bare>
      <Loader.Indicator class={loaderIndicatorSize.small} />
    </Loader.Root>
  )
}

function Keys(props: {keys: readonly string[]; class?: string}): JSX.Element {
  return (
    <span class={`inline-flex items-center gap-1 ${props.class ?? ''}`}>
      <For each={props.keys}>{(key) => <Kbd>{key}</Kbd>}</For>
    </span>
  )
}

function MenuItem(props: UiMenuItem) {
  const value = createUniqueId()

  return (
    <Menu.Item value={value} valueText={props.label} disabled={props.disabled} onSelect={() => props.onSelect()}>
      <Show when={props.icon}>{(icon) => <Icon name={icon()} class={MUTED_ICON} />}</Show>
      <span class="min-w-0 truncate">{props.label}</span>
      <Show when={props.keys?.length}>
        <Keys keys={props.keys ?? []} class="ms-auto" />
      </Show>
    </Menu.Item>
  )
}

function MenuRadioGroup(props: UiMenuRadioGroup): JSX.Element {
  const scope = `${createUniqueId()}:`
  const scoped = (value: string) => `${scope}${value}`

  return (
    <Menu.RadioItemGroup
      value={scoped(props.value)}
      onValueChange={(details) => props.onValueChange(details.value.slice(scope.length))}
    >
      <Show when={props.label}>{(label) => <Menu.ItemGroupLabel>{label()}</Menu.ItemGroupLabel>}</Show>
      <For each={props.items}>
        {(item) => (
          <Menu.RadioItem value={scoped(item.value)} valueText={item.label} disabled={item.disabled}>
            <Menu.ItemText class="min-w-0 truncate">{item.label}</Menu.ItemText>
            <Menu.ItemIndicator>
              <Icon name="check" />
            </Menu.ItemIndicator>
          </Menu.RadioItem>
        )}
      </For>
    </Menu.RadioItemGroup>
  )
}

function MenuCheckbox(props: UiMenuCheckbox): JSX.Element {
  const value = createUniqueId()

  return (
    <Menu.CheckboxItem
      value={value}
      valueText={props.label}
      checked={props.checked}
      disabled={props.disabled}
      closeOnSelect={props.closeOnSelect}
      onCheckedChange={(checked) => props.onCheckedChange(checked)}
    >
      <Menu.ItemText class="min-w-0 truncate">{props.label}</Menu.ItemText>
      <Menu.ItemIndicator>
        <Icon name="check" />
      </Menu.ItemIndicator>
    </Menu.CheckboxItem>
  )
}

function SubTriggerBody(props: Pick<UiMenuSubProps, 'icon' | 'label'>): JSX.Element {
  return (
    <>
      <Show when={props.icon}>{(icon) => <Icon name={icon()} class={MUTED_ICON} />}</Show>
      <span class="min-w-0 truncate">{props.label}</span>
      <Icon name="chevron-right" class={`ms-auto ${MUTED_ICON}`} />
    </>
  )
}

function fence(content: string, language: string | undefined) {
  const longest = Array.from(content.matchAll(/`+/g)).reduce((most, run) => Math.max(most, run[0].length), 0)
  const ticks = '`'.repeat(Math.max(3, longest + 1))
  const info = (language ?? '').replace(/[^\w#+.-]/g, '')

  return `${ticks}${info}\n${content.endsWith('\n') ? content : `${content}\n`}${ticks}`
}
