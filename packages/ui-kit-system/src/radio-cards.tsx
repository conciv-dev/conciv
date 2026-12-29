import {createMemo, createUniqueId, For, Show, splitProps, type JSX} from 'solid-js'
import {RadioGroup as Ark, type RadioGroupRootProps, type RadioGroupValueChangeDetails} from '@ark-ui/solid/radio-group'
import * as radioGroup from '@zag-js/radio-group'
import {describeAnatomy} from './agent/anatomy.js'
import {useMachine, type ChangeDetails} from './agent/use-machine.js'
import {nativeFocusPart} from './native-focus.js'
import {cn} from './utils/cn.js'

const radioGroupMachine = {...radioGroup, described: describeAnatomy(radioGroup.anatomy.build())}

const ROOT = 'flex flex-col gap-1.5 min-w-0'
const ITEM =
  'relative flex items-start gap-2.5 text-sm leading-snug pad-optical-3 rounded-lg border border-strong cursor-pointer select-none trans-chip hover:bg-hover data-checked:border-primary-edge data-checked:bg-primary-soft data-focus-visible:outline-focus data-focus-visible:outline-offset-2 data-invalid:border-error data-disabled:opacity-50 data-disabled:cursor-not-allowed data-readonly:cursor-default data-readonly:hover:bg-transparent'
const CONTROL =
  'grid place-items-center shrink-0 size-4 rounded-pill border border-control trans-border data-checked:border-primary after:content-empty after:size-2 after:rounded-pill after:bg-primary after:scale-0 after:[transition:transform_120ms_var(--ease-expo)] data-checked:after:scale-100 motion-reduce:after:transition-none'
const CONTROL_LINE = 'flex items-center shrink-0 h-1lh'
const BODY = 'flex flex-col gap-0.5 min-w-0'
const TITLE = 'text-sm leading-snug font-medium color-base'
const DESCRIPTION = 'text-sm leading-snug color-muted'

type RootProps = Omit<RadioGroupRootProps, 'onValueChange'> & {
  onValueChange?: (details: RadioGroupValueChangeDetails, change: ChangeDetails) => void
}

function Root(props: RootProps & {readonly getRootNode?: never}) {
  const [machine, rest] = splitProps(props, radioGroup.props)
  const service = useMachine({machine: radioGroupMachine, props: machine, agent: {actions: ['setValue'], closed: true}})
  const api = createMemo(() => radioGroup.connect(service, service.normalize))
  return <Ark.RootProvider value={api} {...rest} />
}

const RadioGroup = {...Ark, Root, ItemHiddenInput: nativeFocusPart(Ark.ItemHiddenInput, 'input')}

type RadioCardOption = {value: string; title: string; description?: string; disabled?: boolean}

type RadioCardsProps = {
  options: RadioCardOption[]
  value: string | undefined
  onValueChange?: (value: string, change: ChangeDetails) => void
  disabled?: boolean
  readOnly?: boolean
  invalid?: boolean
  name?: string
  class?: string
  'aria-label'?: string
}

export function RadioCards(props: RadioCardsProps): JSX.Element {
  const [local] = splitProps(props, [
    'options',
    'value',
    'onValueChange',
    'disabled',
    'readOnly',
    'invalid',
    'name',
    'class',
    'aria-label',
  ])
  return (
    <RadioGroup.Root
      class={cn(ROOT, local.class)}
      value={local.value ?? null}
      onValueChange={(details, change) => {
        if (details.value !== null) local.onValueChange?.(details.value, change)
      }}
      disabled={local.disabled}
      readOnly={local.readOnly}
      invalid={local.invalid}
      name={local.name}
      aria-label={local['aria-label']}
    >
      <For each={local.options}>
        {(option) => {
          const titleId = createUniqueId()
          const descriptionId = createUniqueId()
          return (
            <RadioGroup.Item class={ITEM} value={option.value} disabled={option.disabled}>
              <span class={CONTROL_LINE}>
                <RadioGroup.ItemControl class={CONTROL} />
              </span>
              <span class={BODY}>
                <RadioGroup.ItemText id={titleId} class={TITLE}>
                  {option.title}
                </RadioGroup.ItemText>
                <Show when={option.description}>
                  {(description) => (
                    <span id={descriptionId} class={DESCRIPTION}>
                      {description()}
                    </span>
                  )}
                </Show>
              </span>
              <RadioGroup.ItemHiddenInput
                aria-labelledby={titleId}
                aria-describedby={option.description ? descriptionId : undefined}
              />
            </RadioGroup.Item>
          )
        }}
      </For>
    </RadioGroup.Root>
  )
}

export const RadioGroupPrimitive = RadioGroup
