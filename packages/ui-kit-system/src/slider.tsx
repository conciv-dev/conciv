import {createMemo, splitProps, type ComponentProps} from 'solid-js'
import {Slider as Ark, type SliderRootProps} from '@ark-ui/solid/slider'
import * as slider from '@zag-js/slider'
import {describeAnatomy} from './agent/anatomy.js'
import {useMachine, type CommitDetails} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'
import {cn} from './utils/cn.js'

const sliderMachine = {...slider, described: describeAnatomy(slider.anatomy.build())}

const ROOT = 'flex flex-col gap-1.5 w-full data-disabled:opacity-50 data-disabled:cursor-not-allowed'
const CONTROL = 'relative flex items-center h-4.5 cursor-pointer data-disabled:cursor-not-allowed'
const TRACK = 'relative flex-1 h-1 rounded-pill bg-active overflow-hidden'
const RANGE = 'absolute h-full bg-primary'
const THUMB =
  'size-3.5 rounded-pill bg-current color-base border border-base [transition:transform_100ms_var(--ease-out),background-color_120ms_var(--ease-out),border-color_120ms_var(--ease-out),color_120ms_var(--ease-out)] data-[dragging]:bg-primary data-focus-visible:outline-focus data-focus-visible:outline-offset-2'
const LABEL = 'text-sm font-sans color-muted'

const NativeThumb = nativeFocusPart(Ark.Thumb, 'div')

type RootProps = Omit<SliderRootProps, 'onValueChangeEnd'> & {
  onValueChangeEnd?: (details: slider.ValueChangeDetails, commit: CommitDetails) => void
}

function Root(props: RootProps & {readonly getRootNode?: never}) {
  const [local, machine, rest] = splitProps(props, ['class'], slider.props)
  const service = useMachine({machine: sliderMachine, props: machine, agent: {actions: ['setValue']}})
  const api = createMemo(() => slider.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} class={cn(ROOT, local.class)} />
}

function Control(props: ComponentProps<typeof Ark.Control>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Control {...rest} class={cn(CONTROL, local.class)} />
}

function Track(props: ComponentProps<typeof Ark.Track>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Track {...rest} class={cn(TRACK, local.class)} />
}

function Range(props: ComponentProps<typeof Ark.Range>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Range {...rest} class={cn(RANGE, local.class)} />
}

function Thumb(props: ComponentProps<typeof Ark.Thumb>) {
  const [local, rest] = splitProps(props, ['class'])
  return <NativeThumb {...rest} class={cn(THUMB, local.class)} />
}

function Label(props: ComponentProps<typeof Ark.Label>) {
  const [local, rest] = splitProps(props, ['class'])
  return <Ark.Label {...rest} class={cn(LABEL, local.class)} />
}

export const Slider = {...Ark, Root, Control, Track, Range, Thumb, Label}
