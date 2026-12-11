import {Show, createMemo, createSignal, splitProps, type JSX} from 'solid-js'
import {useMachine} from './agent/use-machine.js'
import {Button} from './button.js'
import {callHandler} from './call-handler.js'
import {Dialog} from './dialog.js'
import * as zagButton from './machines/button/button.js'

type View = 'closed' | 'fit' | 'actual' | {failed: string}

const ZOOM = 'trans-press press-scale focus-visible:outline-focus focus-visible:-outline-offset-2'
const THUMBNAIL_BUTTON = `inline-flex items-center justify-center gap-1.5 self-start max-w-full min-w-11 min-h-11 overflow-hidden rounded-sm border border-base cursor-zoom-in ${ZOOM}`
const THUMBNAIL_IMAGE = 'block max-w-full max-h-40 w-auto h-auto'
const FIT_BUTTON = `flex items-center justify-center gap-1.5 mx-auto w-fit max-w-full border border-transparent cursor-zoom-in ${ZOOM}`
const ACTUAL_BUTTON = `flex items-center justify-center gap-1.5 mx-auto w-max border border-transparent cursor-zoom-out ${ZOOM}`
const FIT_IMAGE = 'block w-auto h-auto max-w-full max-h-[calc(100dvh-8rem)]'
const ACTUAL_IMAGE = 'block w-auto h-auto max-w-none'
const FOOTER = 'flex justify-end'
const FAILED = 'color-error text-xs break-words'

function ZoomButton(props: JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element {
  const [local, rest] = splitProps(props, ['id', 'disabled', 'onClick'])
  const service = useMachine({
    machine: zagButton,
    props: {
      get id() {
        return local.id
      },
      get ids() {
        return local.id === undefined ? undefined : {root: local.id}
      },
      type: 'button',
      get disabled() {
        return local.disabled
      },
      action: (event) => callHandler({handler: local.onClick, event}),
    },
  })
  const api = createMemo(() => zagButton.connect(service, service.normalize))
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
