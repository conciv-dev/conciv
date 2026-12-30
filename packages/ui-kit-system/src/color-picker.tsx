import {cn} from './utils/cn.js'
import {POPUP_IN} from './popup-classes.js'
import Check from 'lucide-solid/icons/check'
import {INPUT_FRAME} from './input-frame.js'
import {LayerPortal} from './layer-portal.js'
import {nativeFocusPart} from './native-focus.js'
import {describeAnatomy} from './agent/anatomy.js'
import {useFieldContext} from '@ark-ui/solid/field'
import * as colorPicker from '@zag-js/color-picker'
import {createMemo, For, type JSX, Show, splitProps} from 'solid-js'
import {ColorPicker as Ark, parseColor} from '@ark-ui/solid/color-picker'
import {type ChangeDetails, type CommitDetails, useMachine} from './agent/use-machine.js'

const colorPickerMachine = {...colorPicker, described: describeAnatomy(colorPicker.anatomy.build())}

const Trigger = nativeFocusPart(Ark.Trigger, 'button')
const AreaThumb = nativeFocusPart(Ark.AreaThumb, 'div')
const ChannelSliderThumb = nativeFocusPart(Ark.ChannelSliderThumb, 'div')
const ChannelInput = nativeFocusPart(Ark.ChannelInput, 'input')

const ROOT = 'flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0'
const CONTROL = 'flex items-center gap-2'
const TRIGGER =
  'grid size-8 shrink-0 p-0 overflow-hidden rounded-lg bg-transparent border border-strong cursor-pointer focus-ring data-disabled:opacity-50 data-disabled:cursor-not-allowed data-readonly:cursor-default'
const VALUE_SWATCH = 'size-full'
const HEX_FRAME = `${INPUT_FRAME} w-24`
const HEX_INPUT =
  'flex-1 w-full min-w-0 bg-transparent border-none pad-optical-1.75 text-inherit font-mono text-sm leading-5 uppercase focus-visible:outline-none read-only:cursor-default'
const PRESETS = 'flex flex-wrap items-center gap-1.5'
const PRESET =
  'grid place-items-center size-6 p-0 rounded-pill bg-transparent border-2 border-transparent cursor-pointer trans-border focus-ring data-checked:border-primary-edge data-disabled:opacity-50 data-disabled:cursor-not-allowed'
const PRESET_SWATCH = 'grid place-items-center size-4.5 rounded-pill leading-3 icon-xl'
const PANEL_EDGE = '[filter:drop-shadow(0_0_1px_var(--chat-surface))]'
const PRESET_CHECK = `color-inverted ${PANEL_EDGE}`
const CONTENT = `not-data-open:hidden data-open:flex ${POPUP_IN} flex-col gap-3 w-56 p-3 z-dropdown rounded-lg bg-base border border-base shadow-lg focus-visible:outline-none`
const AREA = 'relative h-32 overflow-hidden rounded-md touch-none'
const THUMB = `size-3.5 rounded-pill border-2 border-current color-base ${PANEL_EDGE} -translate-x-1/2 -translate-y-1/2 focus-ring`
const SLIDER = 'relative h-3 rounded-pill'
const SLIDER_TRACK = 'h-3 rounded-pill'
const SLIDER_THUMB = `${THUMB} top-1/2`

const HEX = /^#[0-9a-f]{6}$/i

type ColorPickerProps = {
  value: string
  onValueChange?: (value: string) => void
  onValueCommit?: (value: string, commit: CommitDetails) => void
  presets?: string[]
  disabled?: boolean
  readOnly?: boolean
  invalid?: boolean
  class?: string
}

const toCommit = ({reason, source, event}: CommitDetails): CommitDetails =>
  event === undefined ? {reason, source} : {reason, event, source}

const toHex = (details: {value: {toString: (format: 'hex') => string}}): string => details.value.toString('hex')

export function ColorPicker(props: ColorPickerProps): JSX.Element {
  const [local] = splitProps(props, [
    'value',
    'onValueChange',
    'onValueCommit',
    'presets',
    'disabled',
    'readOnly',
    'invalid',
    'class',
  ])
  const field = useFieldContext()
  const invalid = () => local.invalid ?? field?.().invalid
  const service = useMachine({
    machine: colorPickerMachine,
    props: {
      get value() {
        return HEX.test(local.value) ? parseColor(local.value) : undefined
      },
      format: 'hsba',
      get disabled() {
        return local.disabled ?? field?.().disabled
      },
      get readOnly() {
        return local.readOnly ?? field?.().readOnly
      },
      get invalid() {
        return invalid()
      },
      positioning: {strategy: 'fixed', placement: 'bottom-start', gutter: 6},
      onValueChange: (details: colorPicker.ValueChangeDetails, change: ChangeDetails) => {
        local.onValueChange?.(toHex(details))
        if (!api().open) local.onValueCommit?.(toHex(details), toCommit(change))
      },
      onValueChangeEnd: (details: colorPicker.ValueChangeDetails, commit: CommitDetails) => {
        if (api().open) local.onValueCommit?.(toHex(details), commit)
      },
      onOpenChange: (details: colorPicker.OpenChangeDetails, change: ChangeDetails) => {
        if (!details.open) local.onValueCommit?.(api().value.toString('hex'), toCommit(change))
      },
    },
    agent: {actions: ['setValue']},
  })
  const api = createMemo(() => colorPicker.connect(service, service.normalize))
  return (
    <Ark.RootProvider value={api} class={cn(ROOT, local.class)}>
      <Ark.Control class={CONTROL}>
        <Trigger class={TRIGGER}>
          <Ark.ValueSwatch class={VALUE_SWATCH} />
        </Trigger>
        <div class={HEX_FRAME}>
          <ChannelInput
            channel="hex"
            class={HEX_INPUT}
            aria-labelledby={field?.().ids.label}
            aria-describedby={field?.().ariaDescribedby}
            aria-invalid={invalid() || undefined}
          />
        </div>
      </Ark.Control>
      <Show when={local.presets?.length}>
        <Ark.SwatchGroup class={PRESETS}>
          <For each={local.presets}>
            {(preset) => (
              <Ark.SwatchTrigger value={preset} class={PRESET}>
                <Ark.Swatch value={preset} class={PRESET_SWATCH}>
                  <Ark.SwatchIndicator>
                    <Check class={PRESET_CHECK} stroke-width={3} aria-hidden="true" />
                  </Ark.SwatchIndicator>
                </Ark.Swatch>
              </Ark.SwatchTrigger>
            )}
          </For>
        </Ark.SwatchGroup>
      </Show>
      <LayerPortal>
        <Ark.Positioner>
          <Ark.Content class={CONTENT}>
            <Ark.Area class={AREA}>
              <Ark.AreaBackground class="size-full" />
              <AreaThumb class={THUMB} />
            </Ark.Area>
            <Ark.ChannelSlider channel="hue" class={SLIDER}>
              <Ark.ChannelSliderTrack class={SLIDER_TRACK} />
              <ChannelSliderThumb class={SLIDER_THUMB} />
            </Ark.ChannelSlider>
          </Ark.Content>
        </Ark.Positioner>
      </LayerPortal>
      <Ark.HiddenInput aria-hidden="true" />
    </Ark.RootProvider>
  )
}
