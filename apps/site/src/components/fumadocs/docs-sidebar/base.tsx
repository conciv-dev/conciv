import {ChevronDown, ExternalLink} from 'lucide-react'
import {type ComponentProps, createContext, type ReactNode, use, useMemo, useState} from 'react'
import Link, {type LinkProps} from 'fumadocs-core/link'
import {useOnChange} from 'fumadocs-core/utils/use-on-change'
import {cn} from 'cn'
import {Collapsible, CollapsibleContent, CollapsibleTrigger} from '@/components/ui/collapsible'
import {ScrollArea} from '@/components/ui/scroll-area'
import {useMediaQuery} from 'fumadocs-core/utils/use-media-query'
import {Presence} from '@radix-ui/react-presence'
import scrollIntoView from 'scroll-into-view-if-needed'
import {usePathname} from 'fumadocs-core/framework'
import {useTranslations} from '@fuma-translate/react'

type Mode = 'drawer' | 'full'

type SidebarState = {
  open: boolean
  setOpen: React.Dispatch<React.SetStateAction<boolean>>
  defaultOpenLevel: number
  prefetch?: boolean
  mode: Mode
}

export type SidebarProviderProps = {
  defaultOpenLevel?: number
  prefetch?: boolean
  children?: ReactNode
}

type FolderState = {
  open: boolean
  setOpen: React.Dispatch<React.SetStateAction<boolean>>
  depth: number
  collapsible: boolean
}

const SidebarContext = createContext<SidebarState | null>(null)

const FolderContext = createContext<FolderState | null>(null)

export function SidebarProvider({defaultOpenLevel = 0, prefetch, children}: SidebarProviderProps) {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()
  const mode: Mode = useMediaQuery('(width < 768px)') ? 'drawer' : 'full'

  useOnChange(pathname, () => setOpen(false))

  return (
    <SidebarContext
      value={useMemo(
        () => ({open, setOpen, defaultOpenLevel, prefetch, mode}),
        [open, defaultOpenLevel, prefetch, mode],
      )}
    >
      {children}
    </SidebarContext>
  )
}

export function useSidebar(): SidebarState {
  const state = use(SidebarContext)
  if (!state) throw new Error('useSidebar needs the docs layout around it')
  return state
}

export function useFolder(): FolderState {
  const state = use(FolderContext)
  if (!state) throw new Error('a sidebar folder part needs a SidebarFolder around it')
  return state
}

export function useFolderDepth() {
  return use(FolderContext)?.depth ?? 0
}

export function SidebarContent({children}: {children: ReactNode}) {
  const {mode} = useSidebar()
  if (mode !== 'full') return null
  return children
}

export function SidebarViewport({
  area,
  viewport,
  children,
}: {
  area?: ComponentProps<typeof ScrollArea>
  viewport?: ComponentProps<typeof ScrollArea>['viewport']
  children: ReactNode
}) {
  return (
    <ScrollArea
      type="scroll"
      {...area}
      className={cn('overflow-hidden min-h-0 flex-1', area?.className)}
      viewport={{
        ...viewport,
        className: cn(
          '*:flex! *:flex-col! *:gap-0.5! p-4 overscroll-contain mask-[linear-gradient(to_bottom,transparent,white_12px,white_calc(100%-12px),transparent)]',
          viewport?.className,
        ),
      }}
      scrollBar={{
        className: 'data-vertical:w-1.5 data-vertical:border-l-0 p-0 data-[state=hidden]:animate-fd-fade-out',
        thumb: {className: 'bg-fd-border'},
      }}
    >
      {children}
    </ScrollArea>
  )
}

export function SidebarDrawerOverlay(props: ComponentProps<'div'>) {
  const {open, setOpen, mode} = useSidebar()

  if (mode !== 'drawer') return null
  return (
    <Presence present={open}>
      <div data-state={open ? 'open' : 'closed'} onClick={() => setOpen(false)} {...props} />
    </Presence>
  )
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return true
  return target.closest('[role="dialog"]') !== null
}

function listenForEscape(close: () => void) {
  return (node: HTMLElement | null) => {
    if (!node) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      if (isTypingTarget(event.target)) return
      event.preventDefault()
      close()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }
}

export function SidebarDrawerContent({className, children, ...props}: ComponentProps<'aside'>) {
  const {open, setOpen, mode} = useSidebar()
  const [returnFocus, setReturnFocus] = useState<HTMLElement | null>(null)

  if (mode !== 'drawer') return null
  return (
    <Presence present={open}>
      {({present}) => (
        <aside
          id="nd-sidebar-mobile"
          ref={listenForEscape(() => setOpen(false))}
          data-state={open ? 'open' : 'closed'}
          className={cn(!present && 'invisible', className)}
          onFocus={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget))
              setReturnFocus(event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null)
          }}
          onAnimationEnd={(event) => {
            if (!open && event.currentTarget.contains(document.activeElement)) returnFocus?.focus()
          }}
          {...props}
        >
          {children}
        </aside>
      )}
    </Presence>
  )
}

export function SidebarSeparator(props: ComponentProps<'p'>) {
  return <p {...props} />
}

function useScrollIntoViewWhenActive(active: boolean) {
  const {mode} = useSidebar()
  return (node: HTMLElement | null) => {
    if (!active || !node) return
    scrollIntoView(node, {
      boundary: document.getElementById(mode === 'drawer' ? 'nd-sidebar-mobile' : 'nd-sidebar'),
      scrollMode: 'if-needed',
    })
  }
}

export function SidebarItem({
  icon,
  active = false,
  children,
  ...props
}: LinkProps & {
  active?: boolean
  icon?: ReactNode
}) {
  const {prefetch} = useSidebar()

  return (
    <Link
      ref={useScrollIntoViewWhenActive(active)}
      data-active={active}
      aria-current={active ? 'page' : undefined}
      prefetch={prefetch}
      {...props}
    >
      {icon ?? (props.external ? <ExternalLink /> : null)}
      {children}
    </Link>
  )
}

export function SidebarFolder({
  defaultOpen: defaultOpenProp,
  collapsible = true,
  active = false,
  children,
  ...props
}: ComponentProps<'div'> & {
  active?: boolean
  defaultOpen?: boolean
  collapsible?: boolean
}) {
  const {defaultOpenLevel} = useSidebar()
  const depth = useFolderDepth() + 1
  const defaultOpen = !collapsible || active || (defaultOpenProp ?? defaultOpenLevel >= depth)
  const [open, setOpen] = useState(defaultOpen)

  useOnChange(defaultOpen, (next) => {
    if (next) setOpen(next)
  })

  return (
    <Collapsible open={open} onOpenChange={setOpen} disabled={!collapsible} {...props}>
      <FolderContext value={useMemo(() => ({open, setOpen, depth, collapsible}), [collapsible, depth, open])}>
        {children}
      </FolderContext>
    </Collapsible>
  )
}

function FolderChevron({open}: {open: boolean}) {
  return <ChevronDown data-icon className={cn('ms-auto transition-transform', !open && '-rotate-90 rtl:rotate-90')} />
}

export function SidebarFolderTrigger({
  children,
  className,
  style,
  ...props
}: ComponentProps<typeof CollapsibleTrigger>) {
  const {open, collapsible} = useFolder()

  if (!collapsible) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    )
  }

  return (
    <CollapsibleTrigger className={className} style={style} {...props}>
      {children}
      <FolderChevron open={open} />
    </CollapsibleTrigger>
  )
}

export function SidebarFolderLink({
  children,
  active = false,
  ...props
}: LinkProps & {
  active?: boolean
}) {
  const {open, setOpen, collapsible} = useFolder()
  const {prefetch} = useSidebar()

  return (
    <Link
      ref={useScrollIntoViewWhenActive(active)}
      data-active={active}
      aria-current={active ? 'page' : undefined}
      onClick={(event) => {
        if (!collapsible) return
        if (event.target instanceof Element && event.target.matches('[data-icon], [data-icon] *')) {
          setOpen(!open)
          event.preventDefault()
          return
        }
        setOpen(active ? !open : true)
      }}
      prefetch={prefetch}
      {...props}
    >
      {children}
      {collapsible && <FolderChevron open={open} />}
    </Link>
  )
}

export function SidebarFolderContent(props: ComponentProps<typeof CollapsibleContent>) {
  return (
    <CollapsibleContent
      {...props}
      className={cn(
        'overflow-hidden data-[state=closed]:animate-fd-collapsible-up data-[state=open]:animate-fd-collapsible-down',
        props.className,
      )}
    >
      {props.children}
    </CollapsibleContent>
  )
}

export function SidebarTrigger({children, ...props}: ComponentProps<'button'>) {
  const {open, setOpen} = useSidebar()
  const t = useTranslations({note: 'sidebar'})

  return (
    <button
      type="button"
      aria-label={open ? t('Close Sidebar', {note: 'aria-label'}) : t('Open Sidebar', {note: 'aria-label'})}
      aria-expanded={open}
      aria-controls="nd-sidebar-mobile"
      onClick={() => setOpen((previous) => !previous)}
      {...props}
    >
      {children}
    </button>
  )
}
