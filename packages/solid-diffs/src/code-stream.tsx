import {createRenderEffect, createResource, on, onCleanup, Show, untrack, type JSX} from 'solid-js'
import {FileStream, getFiletypeFromFileName, type BaseCodeOptions, type FileContents} from '@pierre/diffs'
import {withHighlights} from './highlighter.js'

export type SolidCodeStreamProps = {
  file: FileContents
  options?: BaseCodeOptions
  class?: string
  style?: JSX.CSSProperties
}

type Feed = {
  stream: ReadableStream<string>
  write: (contents: string) => boolean
  close: () => void
}

function openFeed(contents: string): Feed {
  const state: {controller?: ReadableStreamDefaultController<string>; sent: string} = {sent: contents}
  const stream = new ReadableStream<string>({
    start: (controller) => {
      state.controller = controller
      if (contents !== '') controller.enqueue(contents)
    },
    cancel: () => {
      state.controller = undefined
    },
  })
  return {
    stream,
    write: (next) => {
      if (!next.startsWith(state.sent)) return false
      state.controller?.enqueue(next.slice(state.sent.length))
      state.sent = next
      return true
    },
    close: () => {
      state.controller?.close()
      state.controller = undefined
    },
  }
}

function inheritHostFont(wrapper: HTMLElement): void {
  const host = wrapper.firstElementChild
  if (!(host instanceof HTMLElement)) return
  host.style.fontSize = 'inherit'
  host.style.lineHeight = 'inherit'
}

export function SolidCodeStream(props: SolidCodeStreamProps): JSX.Element {
  const fileStream = new FileStream(
    untrack(() =>
      withHighlights({...props.options, lang: props.file.lang ?? getFiletypeFromFileName(props.file.name)}),
    ),
  )
  const wrapper = Promise.withResolvers<HTMLDivElement>()
  let feed = openFeed(untrack(() => props.file.contents))
  const start = () =>
    wrapper.promise.then(async (element) => {
      await fileStream.setup(feed.stream, element)
      return element
    })
  const [started] = createResource(() => start().then(inheritHostFont))

  createRenderEffect(
    on(
      () => props.file.contents,
      (contents) => {
        if (feed.write(contents)) return
        feed.close()
        fileStream.cleanUp()
        feed = openFeed(contents)
        void start().catch(() => undefined)
      },
      {defer: true},
    ),
  )

  onCleanup(() => {
    feed.close()
    fileStream.cleanUp()
  })

  return (
    <>
      <div ref={wrapper.resolve} class={props.class} style={props.style} />
      <Show when={started.state === 'errored'}>
        <pre class={props.class} style={props.style}>
          {props.file.contents}
        </pre>
      </Show>
    </>
  )
}
