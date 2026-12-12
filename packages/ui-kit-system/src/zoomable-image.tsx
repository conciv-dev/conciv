import {Show, createSignal, splitProps, type JSX} from 'solid-js'
import {Button, useButton} from './button.js'
import {Dialog} from './dialog.js'

type View = 'closed' | 'fit' | 'actual' | {failed: string}

const ZOOM = 'trans-colors-op-transform press-scale focus-visible:outline-focus focus-visible:-outline-offset-2'
const THUMBNAIL_BUTTON = `inline-flex items-center justify-center self-start max-w-full min-w-11 min-h-11 overflow-hidden rounded-sm border border-base cursor-zoom-in ${ZOOM}`
const THUMBNAIL_IMAGE = 'block max-w-full max-h-40 w-auto h-auto'
const VIEWER_BUTTON = `flex items-center justify-center mx-auto border border-transparent ${ZOOM}`
const FIT_BUTTON = `${VIEWER_BUTTON} w-fit max-w-full cursor-zoom-in`
const ACTUAL_BUTTON = `${VIEWER_BUTTON} w-max cursor-zoom-out`
const FIT_IMAGE = 'block w-auto h-auto max-w-full max-h-[calc(100dvh-8rem)]'
const ACTUAL_IMAGE = 'block w-auto h-auto max-w-none'
const FOOTER = 'flex justify-end'
const FAILED = 'color-error text-xs break-words'

function ZoomButton(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  const [machine, rest] = splitProps(props, ['id', 'type', 'disabled', 'onClick'])
  const api = useButton(machine)
  return <button {...api().getRootProps()} {...rest} />
}

export function ZoomableImage(props: {
  src: string
  alt: string
  thumbnail?: JSX.ButtonHTMLAttributes<HTMLButtonElement>
  imageClass?: string
}): JSX.Element {
  const [local] = splitProps(props, ['src', 'alt', 'thumbnail', 'imageClass'])
  const [view, setView] = createSignal<View>('closed')
  const actual = () => view() === 'actual'
  const failed = () => {
    const current = view()
    return typeof current === 'object' && current.failed === local.src
  }
  const fail = () => setView({failed: local.src})
  const viewer = () => (
    <Dialog
      open={view() === 'fit' || actual()}
      onOpenChange={(open) => setView(open ? 'fit' : 'closed')}
      label={local.alt}
      size="xl"
      dismissable
      footer={
        <div class={FOOTER}>
          <Button variant="ghost" onClick={() => setView('closed')}>
            Close
          </Button>
        </div>
      }
    >
      <ZoomButton
        class={actual() ? ACTUAL_BUTTON : FIT_BUTTON}
        aria-label={actual() ? 'Fit to window' : 'Show actual size'}
        onClick={() => setView(actual() ? 'fit' : 'actual')}
      >
        <img src={local.src} alt={local.alt} class={actual() ? ACTUAL_IMAGE : FIT_IMAGE} onError={fail} />
      </ZoomButton>
    </Dialog>
  )
  return (
    <Show when={!failed()} fallback={<p class={FAILED}>Could not load {local.alt}</p>}>
      <ZoomButton
        {...local.thumbnail}
        class={local.thumbnail?.class ?? THUMBNAIL_BUTTON}
        aria-label={`Open ${local.alt}`}
        onClick={() => setView('fit')}
      >
        <img src={local.src} alt={local.alt} class={local.imageClass ?? THUMBNAIL_IMAGE} onError={fail} />
      </ZoomButton>
      {viewer()}
    </Show>
  )
}
