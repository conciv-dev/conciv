import * as TocDefault from '../../../../toc/default'
import * as Base from '../../../../toc'
import {useTranslations} from '@fuma-translate/react'
import {cn} from 'cn'
import {ChevronDown, Text} from 'lucide-react'
import {createContext, use, useMemo, useState, type ComponentProps, type ReactNode} from 'react'
import {useTreePath} from 'fumadocs-ui/contexts/tree'
import {Collapsible, CollapsibleContent, CollapsibleTrigger} from '@/components/ui/collapsible'

export type TOCProps = {
  container?: ComponentProps<'div'>
  header?: ReactNode
  footer?: ReactNode
  list?: TocDefault.TOCItemsProps
}

export function TOC({container, header, footer, list}: TOCProps) {
  const items = Base.useTOCItems()
  const t = useTranslations({note: 'table of contents'})

  if (items.length === 0 && !footer && !header) {
    return <div id="nd-toc-placeholder" className="hidden xl:layout:[--fd-toc-width:268px]" />
  }

  return (
    <div
      id="nd-toc"
      {...container}
      className={cn(
        'sticky top-(--fd-docs-row-3) [grid-area:toc] h-[calc(var(--fd-docs-height)-var(--fd-docs-row-3))] flex flex-col w-(--fd-toc-width) pt-8 pe-4 pb-2 xl:layout:[--fd-toc-width:268px] max-xl:hidden',
        container?.className,
      )}
    >
      {header}
      {items.length > 0 && (
        <>
          <h3 id="toc-title" className="inline-flex items-center gap-1.5 text-sm text-fd-muted-foreground">
            <Text className="size-4" />
            {t('On this page')}
          </h3>
          <Base.TOCScrollArea>
            <TocDefault.TOCItems {...list}>
              {items.map((item) => (
                <TocDefault.TOCItem key={item.url} item={item} />
              ))}
            </TocDefault.TOCItems>
          </Base.TOCScrollArea>
        </>
      )}
      {footer}
    </div>
  )
}

type TocPopoverState = {open: boolean; setOpen: (open: boolean) => void}

const TocPopoverContext = createContext<TocPopoverState | null>(null)

function useTocPopover(): TocPopoverState {
  const state = use(TocPopoverContext)
  if (!state) throw new Error('the toc popover trigger needs a TOCPopover around it')
  return state
}

export type TOCPopoverProps = {
  container?: ComponentProps<'div'>
  trigger?: ComponentProps<'button'>
  content?: ComponentProps<'div'>
  header?: ReactNode
  footer?: ReactNode
  list?: TocDefault.TOCItemsProps
}

function closeOnClickOutside(open: boolean, close: () => void) {
  return (node: HTMLElement | null) => {
    if (!node || !open) return
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !node.contains(event.target)) close()
    }
    window.addEventListener('click', onClick)
    return () => window.removeEventListener('click', onClick)
  }
}

export function TOCPopover({container, trigger, content, header, footer, list}: TOCPopoverProps) {
  const items = Base.useTOCItems()
  const [open, setOpen] = useState(false)

  return (
    <TocPopoverContext value={useMemo(() => ({open, setOpen}), [open])}>
      <Collapsible
        open={open}
        onOpenChange={setOpen}
        data-toc-popover=""
        {...container}
        className={cn(
          'sticky top-(--fd-docs-row-2) z-10 [grid-area:toc-popover] h-(--fd-toc-popover-height) xl:hidden max-xl:layout:[--fd-toc-popover-height:--spacing(10)]',
          container?.className,
        )}
      >
        <header
          ref={closeOnClickOutside(open, () => setOpen(false))}
          role="none"
          className={cn('border-b bg-fd-background/80 backdrop-blur-sm transition-colors', open && 'shadow-lg')}
        >
          <PageTOCPopoverTrigger {...trigger} />
          <PageTOCPopoverContent {...content}>
            {header}
            <Base.TOCScrollArea>
              <TocDefault.TOCItems {...list}>
                {items.map((item) => (
                  <TocDefault.TOCItem key={item.url} item={item} onClick={() => setOpen(false)} />
                ))}
              </TocDefault.TOCItems>
            </Base.TOCScrollArea>
            {footer}
          </PageTOCPopoverContent>
        </header>
      </Collapsible>
    </TocPopoverContext>
  )
}

function PageTOCPopoverTrigger({className, ...props}: ComponentProps<'button'>) {
  const t = useTranslations({note: 'table of contents'})
  const {open} = useTocPopover()
  const items = Base.useItems()
  const selectedIdx = items.findIndex((item) => item.active)
  const path = useTreePath().at(-1)
  const showItem = selectedIdx !== -1 && !open

  return (
    <CollapsibleTrigger
      className={cn(
        'flex w-full h-10 items-center text-sm text-fd-muted-foreground gap-2.5 px-4 py-2.5 text-start focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring [&_svg]:size-4 md:px-6',
        className,
      )}
      data-toc-popover-trigger=""
      {...props}
    >
      <ProgressCircle
        value={(items.findLastIndex((item) => item.active) + 1) / Math.max(1, items.length)}
        max={1}
        className={cn('shrink-0', open && 'text-fd-primary')}
      />
      <span className="grid flex-1 *:my-auto *:row-start-1 *:col-start-1">
        <span
          className={cn(
            'truncate transition-[opacity,translate,color]',
            open && 'text-fd-foreground',
            showItem && 'opacity-0 -translate-y-full pointer-events-none',
          )}
        >
          {path?.name ?? t('On this page')}
        </span>
        <span
          className={cn(
            'truncate transition-[opacity,translate]',
            !showItem && 'opacity-0 translate-y-full pointer-events-none',
          )}
        >
          {items[selectedIdx]?.original.title}
        </span>
      </span>
      <ChevronDown className={cn('shrink-0 transition-transform mx-0.5', open && 'rotate-180')} />
    </CollapsibleTrigger>
  )
}

type ProgressCircleProps = Omit<ComponentProps<'svg'>, 'strokeWidth'> & {
  value: number
  strokeWidth?: number
  size?: number
  min?: number
  max?: number
}

function clamp(input: number, min: number, max: number): number {
  if (input < min) return min
  if (input > max) return max
  return input
}

function ProgressCircle({
  value,
  strokeWidth = 1.5,
  size = 18,
  min = 0,
  max = 100,
  style,
  ...restSvgProps
}: ProgressCircleProps) {
  const normalizedValue = clamp(value, min, max)
  const radius = size / 2 - strokeWidth
  const circumference = 2 * Math.PI * radius
  const progress = (normalizedValue / max) * circumference
  const circleProps = {
    cx: size / 2,
    cy: size / 2,
    r: radius,
    fill: 'none',
    strokeWidth,
  }

  return (
    <svg
      role="progressbar"
      viewBox={`0 0 ${size} ${size}`}
      aria-valuenow={normalizedValue}
      aria-valuemin={min}
      aria-valuemax={max}
      style={{width: size, height: size, ...style}}
      {...restSvgProps}
    >
      <circle {...circleProps} className="stroke-current/25" />
      <circle
        {...circleProps}
        stroke="currentColor"
        strokeDasharray={circumference}
        strokeDashoffset={circumference - progress}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        className="transition-all"
      />
    </svg>
  )
}

function PageTOCPopoverContent(props: ComponentProps<'div'>) {
  return (
    <CollapsibleContent
      data-toc-popover-content=""
      {...props}
      className={cn(
        'overflow-hidden data-[state=closed]:animate-fd-collapsible-up data-[state=open]:animate-fd-collapsible-down pb-[max(--spacing(2),env(safe-area-inset-bottom))]',
        props.className,
      )}
    >
      <div className="flex flex-col px-4 max-h-[50vh] md:px-6">{props.children}</div>
    </CollapsibleContent>
  )
}
