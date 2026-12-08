import {createMemo, createRenderEffect, createResource, on, onCleanup, Show, untrack, type JSX} from 'solid-js'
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
  write: (contents: string) => void
  close: () => void
  isOpen: () => boolean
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
      if (next === state.sent || !next.startsWith(state.sent)) return
      state.controller?.enqueue(next.slice(state.sent.length))
      state.sent = next
    },
    close: () => {
      state.controller?.close()
      state.controller = undefined
    },
    isOpen: () => state.controller !== undefined,
  }
}

export function SolidCodeStream(props: SolidCodeStreamProps): JSX.Element {
  const lang = untrack(() => props.file.lang ?? getFiletypeFromFileName(props.file.name))
  const options = untrack(() => withHighlights({...props.options, lang}))
  const wrapper = Promise.withResolvers<HTMLDivElement>()
  const lineage = createMemo(
    (previous: {run: number; last: string}) => {
      const next = props.file.contents
      return {run: next.startsWith(previous.last) ? previous.run : previous.run + 1, last: next}
    },
    {run: 0, last: untrack(() => props.file.contents)},
  )
  const run = createMemo(() => lineage().run)
  const current = createMemo(
    on(run, () => {
      const feed = openFeed(props.file.contents)
      const fileStream = new FileStream(options)
      onCleanup(() => {
        feed.close()
        fileStream.cleanUp()
      })
      return {feed, fileStream}
    }),
  )
  const [started] = createResource(current, async ({feed, fileStream}) => {
    const element = await wrapper.promise
    await getSharedHighlighter(getHighlighterOptions(lang, options))
    if (!feed.isOpen()) return
    element.replaceChildren()
    return fileStream.setup(feed.stream, element)
  })

  createRenderEffect(
    on(
      () => props.file.contents,
      (contents) => current().feed.write(contents),
      {defer: true},
    ),
  )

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
