import {createContext, use, type ComponentProps} from 'react'
import {CodeBlock, Pre} from 'fumadocs-ui/components/codeblock'
import {PopupContent as TwoslashPopupContent, PopupTrigger as TwoslashPopupTrigger} from 'fumadocs-twoslash/ui'
import {cn} from 'cn'
import {ClipboardCopyButton} from './clipboard-copy-button'

const InPopup = createContext(false)

function readCode(button: HTMLButtonElement): string {
  const pre = button.closest('figure')?.querySelector('pre')
  if (!pre) return ''
  const clone = pre.cloneNode(true)
  if (!(clone instanceof HTMLElement)) return ''
  for (const node of clone.querySelectorAll('.nd-copy-ignore')) node.replaceWith('\n')
  return clone.textContent ?? ''
}

function CopyAction({className}: {className?: string}) {
  return (
    <div className={className}>
      <ClipboardCopyButton readText={readCode} className="rounded-md border bg-fd-background shadow-xs" />
    </div>
  )
}

export function CodeBlockPre(props: ComponentProps<'pre'>) {
  if (use(InPopup)) return <pre {...props} />
  return (
    <CodeBlock {...props} allowCopy={false} Actions={CopyAction}>
      <Pre className="leading-[calc(1em+4px)] tracking-normal">{props.children}</Pre>
    </CodeBlock>
  )
}

export function PopupContent(props: ComponentProps<typeof TwoslashPopupContent>) {
  return (
    <InPopup value={true}>
      <TwoslashPopupContent align="start" {...props} />
    </InPopup>
  )
}

export function PopupTrigger(props: ComponentProps<typeof TwoslashPopupTrigger>) {
  return <TwoslashPopupTrigger {...props} className={cn('border-transparent!', props.className)} />
}
