import {type ComponentProps, createContext, type ReactNode, use} from 'react'
import {cn} from 'cn'
import {TabsContent} from '@/components/ui/tabs'
import {ClipboardCopyButton} from '@/components/clipboard-copy-button'
import {SlidingTabs} from '@/components/docs-tabs'
import {useInTabPanel} from './tabs'
import {GroupTabs, TabsList, TabsTrigger} from './tabs/ui'

const InCodeTabs = createContext(false)

function readCode(button: HTMLButtonElement): string {
  const pre = button.closest('figure')?.querySelector('pre')
  if (!pre) return ''
  const clone = pre.cloneNode(true)
  if (!(clone instanceof HTMLElement)) return ''
  for (const node of clone.querySelectorAll('.nd-copy-ignore')) node.replaceWith('\n')
  return clone.textContent ?? ''
}

function CopyButton() {
  return <ClipboardCopyButton readText={readCode} className="rounded-md border bg-fd-background shadow-xs" />
}

export function Pre(props: ComponentProps<'pre'>) {
  return (
    <pre
      {...props}
      className={cn('w-max min-w-full leading-[calc(1em+4px)] tracking-normal *:flex *:flex-col', props.className)}
    >
      {props.children}
    </pre>
  )
}

export type CodeBlockProps = Omit<ComponentProps<'figure'>, 'title'> & {
  title?: ReactNode
  icon?: ReactNode
  'data-line-numbers'?: boolean
  'data-line-numbers-start'?: number
}

function CodeIcon({icon}: {icon: ReactNode}) {
  if (typeof icon !== 'string') return icon
  // oxlint-disable-next-line react/no-danger
  return <div className="[&_svg]:size-3.5" dangerouslySetInnerHTML={{__html: icon}} />
}

function CodeTitle({title, icon, inTabs}: {title: ReactNode; icon: ReactNode; inTabs: boolean}) {
  return (
    <div
      className={cn(
        'flex items-center gap-2 px-4 text-fd-muted-foreground',
        inTabs ? 'pointer-events-auto col-start-2 row-start-1 min-w-0 justify-end' : 'h-9.5 border-b',
      )}
    >
      <CodeIcon icon={icon} />
      <figcaption className={cn('truncate', inTabs ? 'min-w-0 flex-initial' : 'flex-1')}>{title}</figcaption>
      <div className="-me-2">
        <CopyButton />
      </div>
    </div>
  )
}

function CornerCopy({inTabs}: {inTabs: boolean}) {
  return (
    <div
      className={cn(
        'text-fd-muted-foreground',
        inTabs
          ? 'pointer-events-auto col-start-2 row-start-1 flex min-w-0 items-center justify-end pe-2'
          : 'absolute top-3 right-2 z-2 rounded-lg backdrop-blur-lg',
      )}
    >
      <CopyButton />
    </div>
  )
}

function lineCounter(props: Pick<CodeBlockProps, 'data-line-numbers' | 'data-line-numbers-start'>): string | undefined {
  if (!props['data-line-numbers']) return undefined
  return `line ${Number(props['data-line-numbers-start'] ?? 1) - 1}`
}

export function CodeBlock({title, icon, children, className, style, ...props}: CodeBlockProps) {
  const inTabs = use(InCodeTabs)
  const inTabPanel = useInTabPanel()

  return (
    <figure
      dir="ltr"
      {...props}
      tabIndex={-1}
      style={style}
      className={cn(
        'shiki not-prose relative overflow-hidden border text-sm',
        inTabs ? 'contents bg-fd-secondary' : 'my-4 rounded-xl bg-fd-card',
        inTabPanel && 'only:-m-4 only:border-none',
        className,
      )}
    >
      {title ? <CodeTitle title={title} icon={icon} inTabs={inTabs} /> : <CornerCopy inTabs={inTabs} />}
      <div
        role="region"
        tabIndex={0}
        className={cn(
          'fd-scroll-container max-h-[600px] overflow-auto py-3.5 text-[0.8125rem] focus-visible:ring-2 focus-visible:ring-fd-ring focus-visible:outline-hidden focus-visible:ring-inset',
          inTabs && 'pointer-events-auto col-span-full row-start-2 border-t contain-inline-size',
        )}
        style={{...(title ? {} : {'--padding-right': 'calc(var(--spacing) * 8)'}), counterSet: lineCounter(props)}}
      >
        {children}
      </div>
    </figure>
  )
}

export type CodeBlockTabsProps = Omit<ComponentProps<typeof GroupTabs>, 'values'>

function readTabValues(children: ReactNode): string[] {
  const values: string[] = []
  for (const child of [children].flat(Infinity)) {
    if (child && typeof child === 'object' && 'props' in child) {
      const props: unknown = child.props
      if (props && typeof props === 'object' && 'value' in props && typeof props.value === 'string') {
        values.push(props.value)
      }
    }
  }
  return values
}

export function CodeBlockTabs({className, children, ...props}: CodeBlockTabsProps) {
  return (
    <InCodeTabs value={true}>
      <SlidingTabs>
        <GroupTabs
          {...props}
          values={readTabValues(children)}
          className={cn(
            'relative my-4 grid grid-cols-[auto_minmax(0,1fr)] overflow-hidden rounded-xl border bg-fd-card contain-inline-size',
            className,
          )}
        >
          {children}
        </GroupTabs>
      </SlidingTabs>
    </InCodeTabs>
  )
}

export function CodeBlockTabsList(props: ComponentProps<typeof TabsList>) {
  return (
    <TabsList
      {...props}
      className={cn(
        'col-start-1 row-start-1 flex-row overflow-x-auto px-2 pe-6 text-fd-muted-foreground [--tab-inset:--spacing(2)] mask-r-from-[calc(100%-1.5rem)] [scrollbar-width:none]',
        props.className,
      )}
    />
  )
}

export function CodeBlockTabsTrigger(props: ComponentProps<typeof TabsTrigger>) {
  return (
    <TabsTrigger
      {...props}
      className={cn(
        'items-center gap-2 px-2 py-1.5 text-sm font-medium text-nowrap text-fd-muted-foreground hover:text-fd-accent-foreground data-[state=active]:text-fd-primary dark:text-fd-muted-foreground dark:hover:text-fd-accent-foreground [&_svg]:size-3.5',
        props.className,
      )}
    />
  )
}

export function CodeBlockTab(props: ComponentProps<typeof TabsContent>) {
  return (
    <TabsContent
      forceMount
      {...props}
      className={cn(
        'pointer-events-none col-span-full row-span-2 row-start-1 grid min-w-0 grid-cols-subgrid grid-rows-subgrid data-[state=inactive]:invisible',
        props.className,
      )}
    />
  )
}
