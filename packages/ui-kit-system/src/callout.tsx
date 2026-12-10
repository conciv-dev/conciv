import {createContext, Show, splitProps, useContext, type ComponentProps, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import CircleCheck from 'lucide-solid/icons/circle-check'
import CircleX from 'lucide-solid/icons/circle-x'
import Info from 'lucide-solid/icons/info'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'

export type CalloutTone = 'info' | 'success' | 'warn' | 'danger'

const ROOT =
  'grid-icon-body gap-y-0.5 pad-optical-3.25 border rounded-chat-surface-md font-chat text-chat-sm color-base wrap-anywhere'
const ICON = 'col-start-1 row-start-1 flex svg:icon-line svg:block'
const TITLE = 'font-medium text-cap-box'
const DESCRIPTION = 'color-muted'

type ToneStyle = {surface: string; icon: string; role: 'note' | 'status' | 'alert'; glyph: typeof Info}

const TONE: Record<CalloutTone, ToneStyle> = {
  info: {surface: 'border-base bg-hover', icon: 'color-muted', role: 'note', glyph: Info},
  success: {
    surface: 'border-transparent bg-success-soft',
    icon: 'color-success',
    role: 'note',
    glyph: CircleCheck,
  },
  warn: {surface: 'border-transparent bg-warning-soft', icon: 'color-warning', role: 'status', glyph: TriangleAlert},
  danger: {
    surface: 'border-transparent bg-error-soft',
    icon: 'color-error',
    role: 'alert',
    glyph: CircleX,
  },
}

export function calloutIcon(tone: CalloutTone): Pick<ToneStyle, 'glyph' | 'icon'> {
  return TONE[tone]
}

function defaultTone(): CalloutTone {
  return 'info'
}

const ToneContext = createContext(defaultTone)

function Root(props: ComponentProps<'div'> & {tone?: CalloutTone}): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'tone'])
  const tone = () => local.tone ?? 'info'
  return (
    <ToneContext.Provider value={tone}>
      <div
        role={TONE[tone()].role}
        {...rest}
        data-scope="callout"
        data-part="root"
        data-tone={tone()}
        class={`${ROOT}  ${TONE[tone()].surface}  ${local.class ?? ''}`}
      />
    </ToneContext.Provider>
  )
}

function Icon(props: ComponentProps<'span'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'children'])
  const tone = useContext(ToneContext)
  return (
    <span
      aria-hidden="true"
      {...rest}
      data-scope="callout"
      data-part="icon"
      class={`${ICON}  ${TONE[tone()].icon}  ${local.class ?? ''}`}
    >
      <Show when={local.children !== undefined} fallback={<Dynamic component={TONE[tone()].glyph} />}>
        {local.children}
      </Show>
    </span>
  )
}

function Title(props: ComponentProps<'p'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <p {...rest} data-scope="callout" data-part="title" class={`${TITLE}  ${local.class ?? ''}`} />
}

function Description(props: ComponentProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <div {...rest} data-scope="callout" data-part="description" class={`${DESCRIPTION}  ${local.class ?? ''}`} />
}

export const Callout = {Root, Icon, Title, Description}
