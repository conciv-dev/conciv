import {createMemo, Index, type JSX} from 'solid-js'
import {PinInput as Ark} from '@ark-ui/solid/pin-input'
import * as pinInput from '@zag-js/pin-input'
import {useMachine} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'

const ROOT = 'flex flex-col gap-1'
const LABEL = 'text-[0.75rem] text-chat-text-2 font-chat'
const CONTROL = 'flex gap-2'
const INPUT =
  'size-11 min-w-0 text-center font-chat text-base tabular-nums rounded-chat-surface-md bg-chat-fill text-chat-text [border:1px_solid_var(--chat-line)] focus-ring placeholder:text-chat-text-3 data-[invalid]:[border-color:var(--chat-danger)]'

const Input = nativeFocusPart(Ark.Input, 'input')

export type PinInputControls = {clear: () => void}

export type PinInputProps = {
  label: string
  length: number
  value: string[]
  onValueChange: (value: string[]) => void
  onValueComplete: (code: string, controls: PinInputControls) => void
  digitLabel: (position: number, length: number) => string
  invalid?: boolean
  autoFocus?: boolean
}

export function PinInput(props: PinInputProps): JSX.Element {
  const machineProps: Partial<pinInput.Props> = {
    otp: true,
    type: 'numeric',
    get count() {
      return props.length
    },
    get value() {
      return props.value
    },
    get invalid() {
      return props.invalid
    },
    get autoFocus() {
      return props.autoFocus
    },
    placeholder: '',
    sanitizeValue: (value) => value.replace(/\D/g, ''),
    translations: {inputLabel: (index, length) => props.digitLabel(index + 1, length)},
    onValueChange: (details: pinInput.ValueChangeDetails) => props.onValueChange(details.value),
    onValueComplete: (details: pinInput.ValueChangeDetails) =>
      props.onValueComplete(details.valueAsString, {clear: () => api().clearValue()}),
  }
  const service = useMachine({
    machine: pinInput,
    props: machineProps,
    agent: {actions: ['setValue', 'clearValue'], secret: true},
  })
  const api = createMemo(() => pinInput.connect(service, service.normalize))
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
