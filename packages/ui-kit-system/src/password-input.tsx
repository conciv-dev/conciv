import {createMemo, createUniqueId, Show, splitProps, type JSX} from 'solid-js'
import {useFieldContext} from '@ark-ui/solid/field'
import {PasswordInput as Ark} from '@ark-ui/solid/password-input'
import * as passwordInput from '@zag-js/password-input'
import {mergeProps as mergeHandlers} from '@zag-js/solid'
import Eye from 'lucide-solid/icons/eye'
import EyeOff from 'lucide-solid/icons/eye-off'
import {useMachine} from './agent/use-machine.js'
import * as input from './machines/input/input.js'
import {ClipboardCopyButton} from './clipboard-copy-button.js'
import {INPUT_FRAME} from './input-frame.js'
import {TooltipIconButton} from './tooltip-icon-button.js'

const INPUT =
  'flex-1 w-full min-w-0 bg-transparent [border:none] px-2.5 py-1.25 text-inherit font-chat-mono text-[0.75rem] leading-5 focus-visible:outline-none placeholder:text-chat-text-3 read-only:cursor-default'
const ACTIONS = 'flex items-center gap-0.5 shrink-0 px-0.5'
const ICON = 'size-3.5'
const BUTTON = 'size-7'

type PasswordInputProps = {
  value: string
  onValueChange?: (value: string) => void
  onBlur?: () => void
  copyable?: boolean
  placeholder?: string
  disabled?: boolean
  readOnly?: boolean
  invalid?: boolean
  class?: string
  'aria-label'?: string
}

export function PasswordInput(props: PasswordInputProps): JSX.Element {
  const [local] = splitProps(props, [
    'value',
    'onValueChange',
    'onBlur',
    'copyable',
    'placeholder',
    'disabled',
    'readOnly',
    'invalid',
    'class',
    'aria-label',
  ])
  const field = useFieldContext()
  const disabled = () => local.disabled ?? field?.().disabled
  const readOnly = () => local.readOnly ?? field?.().readOnly
  const id = createUniqueId()
  const inputId = () => field?.().ids.control ?? `p-input-${id}-input`
  const passwordService = useMachine({
    machine: passwordInput,
    props: {
      id,
      get ids() {
        return {input: inputId()}
      },
      get disabled() {
        return disabled()
      },
      get readOnly() {
        return readOnly()
      },
      get invalid() {
        return local.invalid ?? field?.().invalid
      },
      autoComplete: 'new-password',
      // oxlint-disable-next-line conciv/banned-vocabulary
      ignorePasswordManagers: true,
    },
    agent: {actions: ['setVisible', 'toggleVisible'], secret: true},
  })
  const passwordApi = createMemo(() => passwordInput.connect(passwordService, passwordService.normalize))
  const inputService = useMachine({
    machine: input,
    props: {
      get ids() {
        return {root: inputId()}
      },
      get value() {
        return local.value
      },
      onValueChange: (details: {value: string}) => local.onValueChange?.(details.value),
      get disabled() {
        return disabled()
      },
      get readOnly() {
        return readOnly()
      },
    },
    agent: {actions: ['setValue', 'clear'], secret: true},
  })
  const inputApi = createMemo(() => input.connect(inputService, inputService.normalize))
  return (
    <Ark.RootProvider value={passwordApi} class={`min-w-0 ${local.class ?? ''}`}>
      <Ark.Control class={INPUT_FRAME}>
        <Ark.Input
          class={INPUT}
          {...mergeHandlers(
            () => inputApi().getInputProps(),
            () => ({
              placeholder: local.placeholder,
              'aria-label': local['aria-label'],
              onBlur: () => local.onBlur?.(),
            }),
          )}
        />
        <span class={ACTIONS}>
          <Ark.Context>
            {(api) => (
              <Ark.VisibilityTrigger
                asChild={(triggerProps) => (
                  <TooltipIconButton
                    {...triggerProps()}
                    class={BUTTON}
                    tooltip={api().visible ? 'Hide secret' : 'Show secret'}
                    disabled={disabled()}
                  >
                    <Show when={api().visible} fallback={<Eye class={ICON} aria-hidden="true" />}>
                      <EyeOff class={ICON} aria-hidden="true" />
                    </Show>
                  </TooltipIconButton>
                )}
              />
            )}
          </Ark.Context>
          <Show when={local.copyable}>
            <ClipboardCopyButton text={local.value} class={BUTTON} disabled={disabled() || local.value === ''} />
          </Show>
        </span>
      </Ark.Control>
    </Ark.RootProvider>
  )
}
