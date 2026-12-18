import type {JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {z} from 'zod'
import type {IconName, Ui, UiSegmentGroupItem} from '@conciv/frontend-plugin-api'
import type {Size} from './rpc.js'

const Side = z.int().min(200).max(4000)

export const SizeInput = z.object({width: Side, height: Side})

const OFF = 'off'

const CUSTOM = 'custom'

const FIELD = 'flex-1 min-w-0 font-mono tabular-nums'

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
  {value: OFF, label: 'Off', icon: 'monitor'},
]

export function presetId(size: Size | null): string | null {
  if (size === null) return null
  return PRESETS.find((preset) => preset.size.width === size.width && preset.size.height === size.height)?.id ?? null
}

function sizeKey(size: Size | null): string {
  return size === null ? OFF : `${size.width}x${size.height}`
}

function readFields(size: Size | null): Fields {
  return size === null ? {width: '', height: ''} : {width: String(size.width), height: String(size.height)}
}

function sizeSentence(size: Size | null): string {
  return size === null ? 'The page is at the real window size' : `The page is at ${size.width} × ${size.height}`
}

function wrong(value: string): boolean {
  return value !== '' && !Side.safeParse(Number(value)).success
}

type ViewportPanelProps = {
  readonly ui: Ui
  readonly size: Size | null
  readonly savedId: string | null
  readonly busy: boolean
  readonly onPick: (size: Size | null) => void
}

export function ViewportPanel(props: ViewportPanelProps): JSX.Element {
  const [edit, setEdit] = createStore<{key: string; width: string; height: string}>({key: '', width: '', height: ''})
  const fields = (): Fields =>
    edit.key === sizeKey(props.size) ? {width: edit.width, height: edit.height} : readFields(props.size)
  const typed = () => SizeInput.safeParse({width: Number(fields().width), height: Number(fields().height)})
  const write = (axis: Axis, value: string) => setEdit({key: sizeKey(props.size), ...fields(), [axis]: value})
  const apply = () => {
    const asked = typed()
    if (asked.success) props.onPick(asked.data)
  }
  const swap = () => {
    const asked = typed()
    if (asked.success) props.onPick({width: asked.data.height, height: asked.data.width})
  }
  const picked = () => {
    const live = props.size
    if (live !== null) return presetId(live) ?? CUSTOM
    return props.savedId ?? OFF
  }
  const choose = (value: string) => {
    props.onPick(PRESETS.find((preset) => preset.id === value)?.size ?? null)
  }
  return (
    <div class="p-3 flex flex-col gap-3">
      <p role="status" aria-live="polite" class="text-sm color-muted">
        {sizeSentence(props.size)}
      </p>
      <props.ui.SegmentGroup label="Device" items={SEGMENTS} value={picked()} onChange={choose} disabled={props.busy} />
      <div class="flex gap-2 items-center">
        <props.ui.TextInput
          class={FIELD}
          label="Width"
          value={fields().width}
          invalid={wrong(fields().width)}
          disabled={props.busy}
          onInput={(value) => write('width', value)}
          onSubmit={apply}
        />
        <span aria-hidden="true" class="color-faint">
          ×
        </span>
        <props.ui.TextInput
          class={FIELD}
          label="Height"
          value={fields().height}
          invalid={wrong(fields().height)}
          disabled={props.busy}
          onInput={(value) => write('height', value)}
          onSubmit={apply}
        />
        <props.ui.Tooltip value={SWAP}>
          <props.ui.IconButton
            icon="arrow-left-right"
            label={SWAP}
            disabled={props.busy || !typed().success}
            onClick={swap}
          />
        </props.ui.Tooltip>
      </div>
    </div>
  )
}
