import {createMemo, Index, onCleanup, onMount, type JSX} from 'solid-js'
import {PinInput as Ark} from '@ark-ui/solid/pin-input'
import * as pinInput from '@zag-js/pin-input'
import {describeAnatomy} from './agent/anatomy.js'
import {useMachine} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'

const pinInputMachine = {...pinInput, described: describeAnatomy(pinInput.anatomy.build())}

const ROOT = 'group flex flex-col gap-1'
const LABEL = 'text-sm color-muted font-sans'
const CONTROL =
  'flex justify-center gap-3 group-data-invalid:animate-chat-shake group-data-invalid:motion-reduce:animate-none'
const INPUT =
  'size-12 min-w-0 text-center font-sans text-lg tabular-nums rounded-lg bg-hover color-base border border-control focus-ring placeholder:color-faint data-invalid:border-error'

const Input = nativeFocusPart(Ark.Input, 'input')

export type PinInputControls = {clear: () => void; focus: () => void}

export type PinInputProps = {
  label: string
  length: number
  onValueChange?: (value: string[]) => void
  onValueComplete: (code: string, controls: PinInputControls) => void
  digitLabel: (position: number, length: number) => string
  invalid?: boolean
  disabled?: boolean
  onReady?: (controls: PinInputControls | null) => void
}

export function PinInput(props: PinInputProps): JSX.Element {
  const controls: PinInputControls = {
    clear: () => api().clearValue(),
    focus: () => queueMicrotask(() => api().focus()),
  }
  const machineProps: Partial<pinInput.Props> = {
    otp: true,
    type: 'numeric',
    get count() {
      return props.length
    },
    get invalid() {
      return props.invalid
    },
    get disabled() {
      return props.disabled
    },
    placeholder: '',
    sanitizeValue: (value) => value.replace(/\D/g, ''),
    translations: {inputLabel: (index, length) => props.digitLabel(index + 1, length)},
    onValueChange: (details: pinInput.ValueChangeDetails) => props.onValueChange?.(details.value),
    onValueComplete: (details: pinInput.ValueChangeDetails) => props.onValueComplete(details.valueAsString, controls),
  }
  const service = useMachine({
    machine: pinInputMachine,
    props: machineProps,
    agent: {actions: ['setValue', 'clearValue'], secret: true},
  })
  const api = createMemo(() => pinInput.connect(service, service.normalize))
  onMount(() => props.onReady?.(controls))
  onCleanup(() => props.onReady?.(null))
  return (
    <Ark.RootProvider value={api} class={ROOT}>
      <Ark.Label class={LABEL}>{props.label}</Ark.Label>
      <Ark.Control class={CONTROL}>
        <Index each={Array.from({length: props.length}, (_, index) => index)}>
          {(index) => <Input index={index()} class={INPUT} />}
        </Index>
      </Ark.Control>
      <Ark.HiddenInput />
    </Ark.RootProvider>
  )
}
