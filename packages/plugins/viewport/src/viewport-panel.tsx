import {createMemo, onCleanup, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {createEventSignal} from '@solid-primitives/event-listener'
import {Debouncer} from '@tanstack/pacer'
import {z} from 'zod'
import type {IconName, Ui, UiSegmentGroupItem} from '@conciv/frontend-plugin-api'
import type {Size} from './rpc.js'

const Side = z.int().min(200).max(4000)

export const SizeInput = z.object({width: Side, height: Side})

const SMALLEST = Side.minValue ?? 0

const LARGEST = Side.maxValue ?? 0

const CUSTOM = 'custom'

const OFF = 'off'

const SETTLED_MS = 300

const RANGE = `${SMALLEST} to ${LARGEST}`

const STEP_KEYS: readonly string[] = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']

const FIELD = 'w-24'

const SIZE_GROUP = 'inline-flex items-center gap-0.5 p-0.5 rounded-md bg-hover border border-control'

const ROW = 'flex flex-wrap gap-2 items-start'

const SPOKEN = 'sr-only'

const SWAP = 'Swap width and height'

type Preset = {readonly id: string; readonly label: string; readonly icon: IconName; readonly size: Size}

type Fields = {readonly width: number | undefined; readonly height: number | undefined}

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

function sizeSentence(size: Size | null): string {
  return size === null ? 'The page is at the real window size' : `The page is at ${size.width} × ${size.height}`
}

function steppedAt(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('button') !== null
}

function sameSize(size: Size | null, wanted: Size): boolean {
  return size !== null && size.width === wanted.width && size.height === wanted.height
}

type SizeFieldsProps = {
  readonly ui: Ui
  readonly fields: Fields
  readonly swappable: boolean
  readonly onWrite: (axis: Axis, value: number | undefined) => void
  readonly onCommit: (axis: Axis, value: number | undefined) => void
  readonly onStep: () => void
  readonly onSwap: () => void
}

function SizeFields(props: SizeFieldsProps): JSX.Element {
  return (
    <div
      class={SIZE_GROUP}
      onPointerUp={(event) => {
        if (steppedAt(event.target)) props.onStep()
      }}
      onKeyUp={(event) => {
        if (STEP_KEYS.includes(event.key)) props.onStep()
      }}
    >
      <props.ui.NumberInput
        class={FIELD}
        label={`Width in pixels, ${RANGE}`}
        unit="px"
        min={SMALLEST}
        max={LARGEST}
        value={props.fields.width}
        onChange={(value) => props.onWrite('width', value)}
        onCommit={(value) => props.onCommit('width', value)}
      />
      <span aria-hidden="true" class="text-sm color-faint">
        ×
      </span>
      <props.ui.NumberInput
        class={FIELD}
        label={`Height in pixels, ${RANGE}`}
        unit="px"
        min={SMALLEST}
        max={LARGEST}
        value={props.fields.height}
        onChange={(value) => props.onWrite('height', value)}
        onCommit={(value) => props.onCommit('height', value)}
      />
      <props.ui.Tooltip value={SWAP}>
        <props.ui.IconButton icon="arrow-left-right" label={SWAP} disabled={!props.swappable} onClick={props.onSwap} />
      </props.ui.Tooltip>
    </div>
  )
}

type ViewportControlsProps = {
  readonly ui: Ui
  readonly size: Size | null
  readonly real: () => Size
  readonly onPick: (size: Size | null) => void
}

export function ViewportControls(props: ViewportControlsProps): JSX.Element {
  const resized = createEventSignal<{resize: Event}>(window, 'resize')
  const [draft, setDraft] = createStore<{open: boolean; width: number | undefined; height: number | undefined}>({
    open: false,
    width: undefined,
    height: undefined,
  })
  const atPage = createMemo<Size>(() => {
    resized()
    return props.size ?? props.real()
  })
  const fields = (): Fields => (draft.open ? {width: draft.width, height: draft.height} : atPage())
  const picked = () => {
    if (draft.open) return CUSTOM
    if (props.size === null) return OFF
    return presetId(props.size) ?? CUSTOM
  }
  const asked = () => SizeInput.safeParse(fields())
  const apply = (size: Size) => {
    setDraft({open: presetId(size) === null, width: size.width, height: size.height})
    props.onPick(size)
  }
  const settle = new Debouncer(apply, {wait: SETTLED_MS})
  onCleanup(() => settle.cancel())
  const write = (axis: Axis, value: number | undefined) => {
    const next = {...fields(), [axis]: value}
    setDraft({open: true, ...next})
    const wanted = SizeInput.safeParse(next)
    if (wanted.success) settle.maybeExecute(wanted.data)
    else settle.cancel()
  }
  const commit = (axis: Axis, value: number | undefined) => {
    settle.cancel()
    const wanted = SizeInput.safeParse({...fields(), [axis]: value})
    if (wanted.success && !sameSize(props.size, wanted.data)) apply(wanted.data)
  }
  const swap = () => {
    settle.cancel()
    const wanted = asked()
    if (wanted.success) apply({width: wanted.data.height, height: wanted.data.width})
  }
  const choose = (value: string) => {
    settle.cancel()
    if (value === OFF) {
      setDraft('open', false)
      props.onPick(null)
      return
    }
    if (value === CUSTOM) {
      setDraft({open: true, ...fields()})
      return
    }
    const preset = PRESETS.find((candidate) => candidate.id === value)
    if (preset) apply(preset.size)
  }
  return (
    <div class="flex flex-col gap-2 items-start">
      <p class={SPOKEN} role="status" aria-live="polite">
        {sizeSentence(props.size)}
      </p>
      <div class={ROW}>
        <props.ui.SegmentGroup label="Device" items={SEGMENTS} value={picked()} onChange={choose} />
        <SizeFields
          ui={props.ui}
          fields={fields()}
          swappable={asked().success}
          onWrite={write}
          onCommit={commit}
          onStep={() => settle.flush()}
          onSwap={swap}
        />
      </div>
    </div>
  )
}

export function ViewportPanel(props: ViewportControlsProps): JSX.Element {
  return (
    <div class="p-3">
      <ViewportControls ui={props.ui} size={props.size} real={props.real} onPick={props.onPick} />
    </div>
  )
}
