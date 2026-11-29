'use client'

import {createContext, use, type ComponentProps} from 'react'
import {
  CodeBlock,
  CodeBlockTab as FumadocsCodeBlockTab,
  CodeBlockTabs as FumadocsCodeBlockTabs,
  CodeBlockTabsList as FumadocsCodeBlockTabsList,
  Pre,
} from 'fumadocs-ui/components/codeblock'
import {TabsTrigger} from 'fumadocs-ui/components/ui/tabs'
import {PopupContent as TwoslashPopupContent, PopupTrigger as TwoslashPopupTrigger} from 'fumadocs-twoslash/ui'
import {cn} from '@/lib/utils'
import {ClipboardCopyButton} from './clipboard-copy-button'
import {SlidingTabs} from './docs-tabs'

const boxedCopy = '[&_button]:rounded-md [&_button]:border [&_button]:bg-fd-background [&_button]:shadow-xs'

function readCode(button: HTMLButtonElement): string {
  const pre = button.closest('figure')?.querySelector('pre')
  if (!pre) return ''
  const clone = pre.cloneNode(true)
  if (!(clone instanceof HTMLElement)) return ''
  for (const node of clone.querySelectorAll('.nd-copy-ignore')) node.replaceWith('\n')
  return clone.textContent ?? ''
}

function CopyActions({className}: {className?: string}) {
  return (
    <div className={cn(boxedCopy, className)}>
      <ClipboardCopyButton readText={readCode} />
    </div>
  )
}

function TabBarCopyActions({className}: {className?: string}) {
  return (
    <div
      className={cn(boxedCopy, className, 'static flex items-center justify-end rounded-none pe-2 backdrop-blur-none')}
    >
      <ClipboardCopyButton readText={readCode} />
    </div>
  )
}

type CodeChrome = {
  plain: boolean
  figureClass?: string
  viewportClass?: string
  UntitledActions: typeof CopyActions
}

const pageChrome: CodeChrome = {plain: false, UntitledActions: CopyActions}
const tabChrome: CodeChrome = {
  plain: false,
  figureClass: 'contents [&>div:first-child]:border-b-0',
  viewportClass: 'col-span-full row-start-2 border-t contain-inline-size',
  UntitledActions: TabBarCopyActions,
}
const popupChrome: CodeChrome = {plain: true, UntitledActions: CopyActions}

const CodeChromeContext = createContext(pageChrome)

export function CodeBlockPre(props: ComponentProps<'pre'>) {
  const chrome = use(CodeChromeContext)
  if (chrome.plain) return <pre {...props} />
  return (
    <CodeBlock
      {...props}
      allowCopy={false}
      className={cn(chrome.figureClass, props.className)}
      viewportProps={{className: chrome.viewportClass}}
      Actions={props.title ? CopyActions : chrome.UntitledActions}
    >
      <Pre>{props.children}</Pre>
    </CodeBlock>
  )
}

export function CodeBlockTabs(props: ComponentProps<typeof FumadocsCodeBlockTabs>) {
  return (
    <CodeChromeContext value={tabChrome}>
      <SlidingTabs>
        <FumadocsCodeBlockTabs
          {...props}
          className={cn(
            'relative grid grid-cols-[auto_minmax(0,1fr)] overflow-hidden contain-inline-size',
            props.className,
          )}
        />
      </SlidingTabs>
    </CodeChromeContext>
  )
}

export function CodeBlockTabsList(props: ComponentProps<typeof FumadocsCodeBlockTabsList>) {
  return (
    <FumadocsCodeBlockTabsList
      {...props}
      className={cn(
        'col-start-1 row-start-1 pe-6 [--tab-inset:--spacing(2)] mask-r-from-[calc(100%-1.5rem)] [scrollbar-width:none]',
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
        'inline-flex items-center gap-2 px-2 py-1.5 text-sm font-medium text-nowrap transition-colors hover:text-fd-accent-foreground data-[state=active]:text-fd-primary [&_svg]:size-3.5',
        props.className,
      )}
    />
  )
}

export function CodeBlockTab(props: ComponentProps<typeof FumadocsCodeBlockTab>) {
  return (
    <FumadocsCodeBlockTab
      forceMount
      {...props}
      className={cn(
        'pointer-events-none col-span-full row-span-2 row-start-1 grid min-w-0 grid-cols-subgrid grid-rows-subgrid data-[state=inactive]:invisible [&>figure>*]:pointer-events-auto [&>figure:first-of-type>div:first-child]:col-start-2 [&>figure:first-of-type>div:first-child]:row-start-1 [&>figure:first-of-type>div:first-child]:h-auto [&>figure:first-of-type>div:first-child]:justify-end [&>figure:first-of-type>div:first-child]:min-w-0 [&_figcaption]:min-w-0 [&_figcaption]:flex-initial',
        props.className,
      )}
    />
  )
}

export function PopupContent(props: ComponentProps<typeof TwoslashPopupContent>) {
  return (
    <CodeChromeContext value={popupChrome}>
      <TwoslashPopupContent align="start" {...props} />
    </CodeChromeContext>
  )
}

export function PopupTrigger(props: ComponentProps<typeof TwoslashPopupTrigger>) {
  return <TwoslashPopupTrigger {...props} className={cn('border-transparent!', props.className)} />
}
