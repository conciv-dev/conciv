import {createMemo, Show, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createEventSignal} from '@solid-primitives/event-listener'
import {z} from 'zod'
import type {IconName, Ui, UiSegmentGroupItem} from '@conciv/frontend-plugin-api'
import type {Size} from './rpc.js'

const SMALLEST = 200

const LARGEST = 4000

const Side = z.int().min(SMALLEST).max(LARGEST)

export const SizeInput = z.object({width: Side, height: Side})

const CUSTOM = 'custom'

const OFF = 'off'

const RANGE = `${SMALLEST} to ${LARGEST}`

const REFUSED = `A width and a height are whole numbers of pixels, ${RANGE}.`

const FIELD = 'w-16 font-mono tabular-nums'

const SWAP = 'Swap width and height'

type Preset = {readonly id: string; readonly label: string; readonly icon: IconName; readonly size: Size}

type Fields = {readonly width: string; readonly height: string}

type Axis = keyof Fields

const PRESETS: readonly Preset[] = [
  {id: 'phone', label: 'Phone', icon: 'smartphone', size: {width: 390, height: 844}},
  {id: 'tablet', label: 'Tablet', icon: 'tablet', size: {width: 768, height: 1024}},
  {id: 'laptop', label: 'Laptop', icon: 'laptop', size: {width: 1280, height: 800}},
]

const SEGMENTS: readonly UiSegmentGroupItem[] = [
  ...PRESETS.map((preset) => ({value: preset.id, label: preset.label, icon: preset.icon})),
  {value: CUSTOM, label: 'Custom', icon: 'sliders-horizontal'},
  {value: OFF, label: 'Off', icon: 'monitor'},
]

export function presetId(size: Size | null): string | null {
  if (size === null) return null
  return PRESETS.find((preset) => preset.size.width === size.width && preset.size.height === size.height)?.id ?? null
}

function readFields(size: Size): Fields {
  return {width: String(size.width), height: String(size.height)}
}

function sizeSentence(size: Size | null): string {
  return size === null ? 'The page is at the real window size' : `The page is at ${size.width} × ${size.height}`
}

function outOfRange(value: string): boolean {
  return !Side.safeParse(Number(value)).success
}

type SizeFieldsProps = {
  readonly ui: Ui
  readonly fields: Fields
  readonly editable: boolean
  readonly showRefusal: boolean
  readonly onWrite: (axis: Axis, value: string) => void
  readonly onSubmit: () => void
  readonly onSwap: () => void
}

function SizeFields(props: SizeFieldsProps): JSX.Element {
  return (
    <div class="flex gap-1.5 items-center">
      <props.ui.TextInput
        class={FIELD}
        label={`Width in pixels, ${RANGE}`}
        value={props.fields.width}
        disabled={!props.editable}
        invalid={props.showRefusal && outOfRange(props.fields.width)}
        onInput={(value) => props.onWrite('width', value)}
        onSubmit={props.onSubmit}
      />
      <span aria-hidden="true" class="text-sm color-faint">
        ×
      </span>
      <props.ui.TextInput
        class={FIELD}
        label={`Height in pixels, ${RANGE}`}
        value={props.fields.height}
        disabled={!props.editable}
        invalid={props.showRefusal && outOfRange(props.fields.height)}
        onInput={(value) => props.onWrite('height', value)}
        onSubmit={props.onSubmit}
      />
      <props.ui.Tooltip value={SWAP}>
        <props.ui.IconButton icon="arrow-left-right" label={SWAP} disabled={!props.editable} onClick={props.onSwap} />
      </props.ui.Tooltip>
    </div>
  )
}

type ViewportControlsProps = {
  readonly ui: Ui
  readonly size: Size | null
  readonly real: () => Size
  readonly busy: boolean
  readonly onPick: (size: Size | null) => void
}

export function ViewportControls(props: ViewportControlsProps): JSX.Element {
  const resized = createEventSignal<{resize: Event}>(window, 'resize')
  const [draft, setDraft] = createStore({open: false, width: '', height: '', showRefusal: false})
  const atPage = createMemo<Size>(() => {
    resized()
    return props.size ?? props.real()
  })
  const fields = (): Fields => (draft.open ? {width: draft.width, height: draft.height} : readFields(atPage()))
  const picked = () => {
    if (draft.open) return CUSTOM
    if (props.size === null) return OFF
    return presetId(props.size) ?? CUSTOM
  }
  const editable = () => picked() === CUSTOM && !props.busy
  const asked = () => SizeInput.safeParse({width: Number(fields().width), height: Number(fields().height)})
  const apply = (size: Size) => {
    setDraft({open: presetId(size) === null, showRefusal: false, ...readFields(size)})
    props.onPick(size)
  }
  const submit = () => {
    const wanted = asked()
    if (wanted.success) apply(wanted.data)
    else setDraft('showRefusal', true)
  }
  const swap = () => {
    const wanted = asked()
    if (wanted.success) apply({width: wanted.data.height, height: wanted.data.width})
    else setDraft('showRefusal', true)
  }
  const write = (axis: Axis, value: string) => setDraft({open: true, showRefusal: false, ...fields(), [axis]: value})
  const choose = (value: string) => {
    if (value === OFF) {
      setDraft({open: false, showRefusal: false})
      props.onPick(null)
      return
    }
    if (value === CUSTOM) {
      setDraft({open: true, showRefusal: false, ...fields()})
      return
    }
    const preset = PRESETS.find((candidate) => candidate.id === value)
    if (preset) apply(preset.size)
  }
  return (
    <div class="flex flex-wrap gap-2 items-center">
      <props.ui.SegmentGroup label="Device" items={SEGMENTS} value={picked()} onChange={choose} disabled={props.busy} />
      <SizeFields
        ui={props.ui}
        fields={fields()}
        editable={editable()}
        showRefusal={draft.showRefusal}
        onWrite={write}
        onSubmit={submit}
        onSwap={swap}
      />
      <Show when={draft.showRefusal}>
        <p role="status" aria-live="polite" class="text-xs color-error">
          {REFUSED}
        </p>
      </Show>
    </div>
  )
}

export function ViewportPanel(props: ViewportControlsProps): JSX.Element {
  return (
    <div class="p-3 flex flex-col gap-3 items-start">
      <p role="status" aria-live="polite" class="text-sm color-muted">
        {sizeSentence(props.size)}
      </p>
      <ViewportControls ui={props.ui} size={props.size} real={props.real} busy={props.busy} onPick={props.onPick} />
    </div>
  )
}
