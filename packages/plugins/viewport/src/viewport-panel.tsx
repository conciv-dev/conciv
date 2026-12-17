import {For, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {z} from 'zod'
import type {Ui} from '@conciv/frontend-plugin-api'
import type {Size} from './rpc.js'

const Side = z.int().min(200).max(4000)

export const SizeInput = z.object({width: Side, height: Side})

type Preset = {readonly id: string; readonly size: Size}

const PRESETS: readonly Preset[] = [
  {id: 'phone', size: {width: 390, height: 844}},
  {id: 'tablet', size: {width: 768, height: 1024}},
  {id: 'laptop', size: {width: 1280, height: 800}},
]

export function sizeLabel(size: Size): string {
  return `${size.width} × ${size.height}`
}

export function presetId(size: Size | null): string | null {
  if (size === null) return null
  return PRESETS.find((preset) => preset.size.width === size.width && preset.size.height === size.height)?.id ?? null
}

export function sizeSentence(size: Size | null): string {
  return size === null ? 'The page is at the real window size' : `The page is at ${sizeLabel(size)}`
}

type ViewportPanelProps = {
  readonly ui: Ui
  readonly size: Size | null
  readonly savedId: string | null
  readonly busy: boolean
  readonly onPick: (size: Size | null) => void
}

export function ViewportPanel(props: ViewportPanelProps): JSX.Element {
  const [draft, setDraft] = createStore({width: '', height: ''})
  const custom = () => SizeInput.safeParse({width: Number(draft.width), height: Number(draft.height)})
  const applyCustom = () => {
    const asked = custom()
    if (asked.success) props.onPick(asked.data)
  }
  const chosen = (preset: Preset) => {
    const live = props.size
    if (live !== null) return live.width === preset.size.width && live.height === preset.size.height
    return props.savedId === preset.id
  }
  return (
    <div class="p-3 flex flex-col gap-3">
      <p role="status" aria-live="polite" class="text-sm color-muted">
        {sizeSentence(props.size)}
      </p>
      <div class="flex flex-wrap gap-2">
        <For each={PRESETS}>
          {(preset) => (
            <props.ui.Button
              size="small"
              variant={chosen(preset) ? 'contrast' : 'neutral'}
              disabled={props.busy}
              onClick={() => props.onPick(preset.size)}
            >
              {sizeLabel(preset.size)}
            </props.ui.Button>
          )}
        </For>
        <props.ui.Button
          size="small"
          variant="ghost"
          disabled={props.busy || props.size === null}
          onClick={() => props.onPick(null)}
        >
          Off
        </props.ui.Button>
      </div>
      <div class="flex flex-wrap gap-2 items-end">
        <props.ui.TextInput
          label="Width"
          value={draft.width}
          onInput={(value) => setDraft('width', value)}
          onSubmit={applyCustom}
          placeholder="390"
        />
        <props.ui.TextInput
          label="Height"
          value={draft.height}
          onInput={(value) => setDraft('height', value)}
          onSubmit={applyCustom}
          placeholder="844"
        />
        <props.ui.Button
          size="small"
          variant="neutral"
          disabled={props.busy || !custom().success}
          onClick={applyCustom}
        >
          Apply
        </props.ui.Button>
      </div>
    </div>
  )
}
