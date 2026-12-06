import {createMemo, createEffect, createUniqueId, mergeProps, onMount, Show, splitProps, type JSX} from 'solid-js'
import {Field, useFieldContext} from '@ark-ui/solid/field'
import {useFieldsetContext} from '@ark-ui/solid/fieldset'
import {mergeProps as mergeHandlers} from '@zag-js/solid'
import {makeEventListener} from '@solid-primitives/event-listener'
import {createResizeObserver} from '@solid-primitives/resize-observer'
import {useMachine} from './agent/use-machine.js'
import * as input from './machines/input/input.js'
import * as textarea from './machines/textarea/textarea.js'
import {applyAutosize} from './autosize.js'
import {INPUT_FRAME} from './input-frame.js'

const ROOT = 'flex flex-col gap-1'
const LABEL = 'text-chat-sm text-chat-text-2 font-chat'
const INPUT =
  'flex-1 self-center w-full min-w-0 bg-transparent border-none text-inherit font-inherit-all focus-visible:outline-none placeholder:text-chat-text-3 read-only:cursor-default disabled:cursor-not-allowed'
const INPUT_SIZE = {md: `${INPUT} pad-optical-1.5`, lg: `${INPUT} pad-optical-2.25`}
const MONO = 'font-chat-mono text-chat-sm'
const ADDON =
  'flex items-center gap-1.5 shrink-0 px-2.5 text-chat-text-3 font-chat-mono text-chat-sm whitespace-nowrap border-e border-chat-line-soft'
const SUFFIX =
  'flex items-center gap-1.5 shrink-0 px-2.5 text-chat-text-3 font-chat-mono text-chat-sm whitespace-nowrap'
const END = 'flex items-center shrink-0 border-s border-chat-line-soft'

type TextFieldProps = Omit<JSX.InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  size?: 'md' | 'lg'
  label?: string
  addonStart?: JSX.Element
  addonEnd?: JSX.Element
  action?: JSX.Element
  mono?: boolean
}

export function TextField(props: TextFieldProps): JSX.Element {
  const [local, machine, rest] = splitProps(
    props,
    ['label', 'class', 'addonStart', 'addonEnd', 'action', 'mono', 'size', 'id'],
    ['value', 'disabled', 'readOnly', 'required'],
  )
  const field = useFieldContext()
  const fieldset = useFieldsetContext()
  const id = createUniqueId()
  const service = useMachine({
    machine: input,
    props: {
      id,
      get ids() {
        return local.id === undefined ? undefined : {root: local.id}
      },
      get value() {
        return valueText(machine.value)
      },
      get disabled() {
        return machine.disabled ?? fieldset?.().disabled
      },
      get readOnly() {
        return machine.readOnly
      },
      get required() {
        return machine.required
      },
    },
    agent: {actions: ['setValue', 'clear']},
  })
  const api = createMemo(() => input.connect(service, service.normalize))
  const frame = (): JSX.Element => (
    <div class={INPUT_FRAME}>
      <Show when={local.addonStart}>
        {(addon) => (
          <span class={ADDON}>
            <span class="text-cap-box">{addon()}</span>
          </span>
        )}
      </Show>
      <Field.Input
        class={`${INPUT_SIZE[local.size ?? 'md']}  ${local.mono ? MONO : ''}`}
        {...mergeHandlers(() => api().getInputProps(), rest)}
      />
      <Show when={local.addonEnd}>
        {(addon) => (
          <span class={SUFFIX}>
            <span class="text-cap-box">{addon()}</span>
          </span>
        )}
      </Show>
      <Show when={local.action}>{(action) => <span class={END}>{action()}</span>}</Show>
    </div>
  )
  return (
    <Show when={!field} fallback={<div class={`min-w-0 ${local.class ?? ''}`}>{frame()}</div>}>
      <Show when={local.label} fallback={<div class={`${ROOT}  ${local.class ?? ''}`}>{frame()}</div>}>
        {(label) => (
          <Field.Root class={`${ROOT}  ${local.class ?? ''}`} ids={{control: local.id ?? `input:${id}`}}>
            <Field.Label class={LABEL}>{label()}</Field.Label>
            {frame()}
          </Field.Root>
        )}
      </Show>
    </Show>
  )
}

function valueText(value: string | number | string[] | undefined): string | undefined {
  if (value === undefined) {
    return undefined
  }
  return Array.isArray(value) ? value.join(',') : String(value)
}

const TEXTAREA =
  'w-full resize-none font-chat text-chat-md leading-chat rounded-chat-surface-md bg-chat-sunken text-chat-text-hi border border-chat-line-2 pad-optical-1.5 trans-composer hover-editable:border-chat-text/30 focus-ring focus-visible:border-chat-accent aria-invalid:border-chat-danger read-only:bg-chat-fill-soft read-only:text-chat-text-2 disabled:opacity-50 disabled:cursor-not-allowed placeholder:text-chat-text-3'

const TEXTAREA_BARE = 'w-full resize-none bg-transparent border-none font-inherit-all focus-visible:outline-none'

export type TextAreaProps = Omit<JSX.TextareaHTMLAttributes<HTMLTextAreaElement>, 'style'> & {
  minRows?: number
  maxRows?: number
  onHeightChange?: (height: number) => void
  unstyled?: boolean
}

export function TextArea(props: TextAreaProps): JSX.Element {
  const merged = mergeProps({minRows: 1, maxRows: 5}, props)
  const [local, rest] = splitProps(merged, [
    'class',
    'minRows',
    'maxRows',
    'onHeightChange',
    'onInput',
    'value',
    'ref',
    'unstyled',
    'disabled',
    'readOnly',
    'required',
    'id',
  ])
  const field = useFieldContext()
  const service = useMachine({
    machine: textarea,
    props: {
      get ids() {
        return local.id === undefined ? undefined : {root: local.id}
      },
      get value() {
        return valueText(local.value)
      },
      get disabled() {
        return local.disabled
      },
      get readOnly() {
        return local.readOnly
      },
      get required() {
        return local.required
      },
    },
    agent: {actions: ['setValue', 'clear']},
  })
  const api = createMemo(() => textarea.connect(service, service.normalize))
  let el: HTMLTextAreaElement | undefined
  let lastHeight = 0
  const grow = () => {
    if (!el?.isConnected) return
    const height = applyAutosize(el, local.minRows, local.maxRows)
    if (height === lastHeight) return
    lastHeight = height
    local.onHeightChange?.(height)
  }
  onMount(grow)
  createResizeObserver(
    () => el,
    () => requestAnimationFrame(grow),
  )
  makeEventListener(document.fonts, 'loadingdone', grow)
  createEffect(() => {
    void local.value
    grow()
  })
  return (
    <textarea
      {...field?.().getTextareaProps()}
      ref={(node) => {
        el = node
        const forwardRef = local.ref
        if (typeof forwardRef === 'function') forwardRef(node)
      }}
      rows={local.minRows}
      class={`${local.unstyled ? TEXTAREA_BARE : TEXTAREA}  ${local.class ?? ''}`}
      {...mergeHandlers(() => api().getTextareaProps(), {
        onInput: (event: InputEvent & {currentTarget: HTMLTextAreaElement; target: HTMLTextAreaElement}) => {
          grow()
          if (typeof local.onInput === 'function') local.onInput(event)
        },
      })}
      {...rest}
    />
  )
}
