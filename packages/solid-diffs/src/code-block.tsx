import {children, createMemo, onCleanup, Show, untrack, type JSX} from 'solid-js'
import {unwrap} from 'solid-js/store'
import {File, type FileContents, type FileOptions} from '@pierre/diffs'
import {syncRender} from './render-sync.js'
import {withHighlights} from './highlighter.js'
import {withScrollableCode} from './scrollable-code.js'

export type SolidCodeBlockProps = {
  file: FileContents
  options?: FileOptions<undefined, undefined>
  class?: string
  style?: JSX.CSSProperties
  headerMetadata?: JSX.Element
  customHeader?: JSX.Element
}

export function SolidCodeBlock(props: SolidCodeBlockProps): JSX.Element {
  let instance: File<undefined> | null = null
  const metadata = children(() => props.headerMetadata)
  const customHeader = children(() => props.customHeader)
  const options = createMemo(() => withHighlights(withScrollableCode(props.options ?? {})))

  const requestRender = syncRender({
    target: () => instance,
    payload: () => ({file: unwrap(props.file)}),
    options,
  })

  const setRef = (node: HTMLElement) => {
    onCleanup(() => {
      instance?.cleanUp()
      instance = null
    })
    untrack(() => {
      instance = new File(options(), undefined, requestRender)
      void instance.hydrate({file: unwrap(props.file), fileContainer: node})
    })
  }

  return (
    <diffs-container ref={(node) => setRef(node)} class={props.class} style={props.style}>
      <Show when={metadata()}>
        <div slot="header-metadata">{metadata()}</div>
      </Show>
      <Show when={customHeader()}>
        <div slot="header-custom">{customHeader()}</div>
      </Show>
    </diffs-container>
  )
}
