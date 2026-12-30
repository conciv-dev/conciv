import {cn} from 'cn'
import {type ComponentProps, createContext, use} from 'react'
import {CodeBlock, Pre} from 'fumadocs-ui/components/codeblock'
import {PopupContent as TwoslashPopupContent, PopupTrigger as TwoslashPopupTrigger} from 'fumadocs-twoslash/ui'

const InPopup = createContext(false)

export function CodeBlockPre(props: ComponentProps<'pre'>) {
  if (use(InPopup)) return <pre {...props} />
  return (
    <CodeBlock {...props}>
      <Pre>{props.children}</Pre>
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
