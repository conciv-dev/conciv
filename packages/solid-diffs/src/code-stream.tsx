import {createRenderEffect, createResource, on, onCleanup, Show, untrack, type JSX} from 'solid-js'
import {
  FileStream,
  getFiletypeFromFileName,
  getHighlighterOptions,
  getSharedHighlighter,
  type BaseCodeOptions,
  type FileContents,
} from '@pierre/diffs'
import {withHighlights} from './highlighter.js'

export type SolidCodeStreamProps = {
  file: FileContents
  options?: BaseCodeOptions
  class?: string
  plainClass?: string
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

export function SolidCodeStream(props: SolidCodeStreamProps): JSX.Element {
  const lang = untrack(() => props.file.lang ?? getFiletypeFromFileName(props.file.name))
  const options = untrack(() => withHighlights({...props.options, lang}))
  const wrapper = Promise.withResolvers<HTMLDivElement>()
  let feed = openFeed(untrack(() => props.file.contents))
  let fileStream: FileStream | undefined = new FileStream(options)
  let setUp: {stream: FileStream; done: Promise<void>} | undefined
  const [started, {refetch}] = createResource(async () => {
    const element = await wrapper.promise
    await getSharedHighlighter(getHighlighterOptions(lang, options))
    const current = fileStream
    if (current === undefined) return
    if (current === setUp?.stream) return setUp.done
    element.replaceChildren()
    setUp = {stream: current, done: current.setup(feed.stream, element)}
    return setUp.done
  })

  createRenderEffect(
    on(
      () => props.file.contents,
      (contents) => {
        if (feed.write(contents)) return
        feed.close()
        fileStream?.cleanUp()
        fileStream = new FileStream(options)
        feed = openFeed(contents)
        void refetch()
      },
      {defer: true},
    ),
  )

  onCleanup(() => {
    feed.close()
    fileStream?.cleanUp()
    fileStream = undefined
  })

  return (
    <>
      <div ref={wrapper.resolve} class={props.class} style={props.style} />
      <Show when={started.error !== undefined}>
        <pre class={props.plainClass ?? props.class} style={props.style}>
          {props.file.contents}
        </pre>
      </Show>
    </>
  )
}
