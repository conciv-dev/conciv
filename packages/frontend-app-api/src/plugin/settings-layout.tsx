import {Show, children, createUniqueId, type JSX} from 'solid-js'
import {Icon} from '@conciv/ui-kit-chat'
import {FieldPrimitive as Field} from '@conciv/ui-kit-system'

const LABEL = 'flex items-center gap-2 text-sm leading-inherit font-medium color-base'
const HINT = 'text-xs leading-snug color-muted'
const ROW = 'flex items-center gap-3 min-h-11.5 py-2.5 px-3'
const STACK = 'flex flex-col gap-2.5 p-3'
const ROW_TEXT = 'flex flex-1 min-w-0 flex-col gap-0.5'
const HEADLINE = 'flex min-w-0 items-baseline gap-x-2'
const SECTION = 'flex flex-col overflow-hidden rounded-lg border *:not-first:border-bs *:not-first:border-base'
const SECTION_PLAIN = `${SECTION} border-base bg-hover`
const SECTION_DANGER = `${SECTION} border-transparent bg-error-soft`
const SECTION_HEAD = 'flex items-start gap-2.5 pt-3 px-3 pb-2.5'
const SECTION_TITLE = 'flex items-center gap-1.75 font-display text-sm leading-inherit font-semibold'
const HEADER = 'flex h-13 shrink-0 items-center gap-1.5 border-be border-base'
const HEADER_TITLE = 'font-display text-sm font-semibold color-base leading-tight'
export const NOTE_TEXT = 'font-mono text-xs leading-inherit color-faint'
export const LOCK = `inline-flex items-center gap-1.25 ${NOTE_TEXT}`
const NOTE = `flex-1 min-w-0 truncate ${NOTE_TEXT}`
const ERROR = 'text-xs leading-snug color-error'

type SettingsHeaderProps = {
  title: JSX.Element
  description?: JSX.Element
  leading?: JSX.Element
  actions?: JSX.Element
  class?: string
}

export function SettingsHeader(props: SettingsHeaderProps): JSX.Element {
  const description = children(() => props.description)
  return (
    <header class={props.class === undefined ? HEADER : `${HEADER} ${props.class}`}>
      {props.leading}
      <div class={ROW_TEXT}>
        <h2 class={HEADER_TITLE}>{props.title}</h2>
        <Show when={description()}>
          <p class={HINT}>{description()}</p>
        </Show>
      </div>
      {props.actions}
    </header>
  )
}

type GroupProps = {
  title?: JSX.Element
  description?: string
  danger?: boolean
  children: JSX.Element
  footer?: JSX.Element
}

export function Group(props: GroupProps): JSX.Element {
  const titleId = createUniqueId()
  return (
    <section
      class={props.danger ? SECTION_DANGER : SECTION_PLAIN}
      aria-labelledby={props.title === undefined ? undefined : titleId}
    >
      <Show when={props.title !== undefined}>
        <div class={SECTION_HEAD}>
          <div class={ROW_TEXT}>
            <span class={HEADLINE}>
              <h3 id={titleId} class={`${SECTION_TITLE} ${props.danger ? 'color-error' : 'color-base'}`}>
                {props.title}
              </h3>
            </span>
            <Show when={props.description}>
              <p class={HINT}>{props.description}</p>
            </Show>
          </div>
        </div>
      </Show>
      {props.children}
      {props.footer}
    </section>
  )
}

type ActionRowProps = {
  label: JSX.Element
  hint?: JSX.Element
  id?: string
  leading?: JSX.Element
  children: JSX.Element
}

export function ActionRow(props: ActionRowProps): JSX.Element {
  const hint = children(() => props.hint)
  return (
    <div class={ROW} data-action={props.id}>
      {props.leading}
      <span class={ROW_TEXT}>
        <span class={LABEL}>{props.label}</span>
        <Show when={hint()}>
          <span class={HINT}>{hint()}</span>
        </Show>
      </span>
      {props.children}
    </div>
  )
}

type SettingRowProps = {
  label: JSX.Element
  hint?: JSX.Element
  note?: string
  lock?: string
  error?: string
  layout?: 'row' | 'stack'
  children: JSX.Element
}

export function SettingRow(props: SettingRowProps): JSX.Element {
  return (
    <Field.Root
      class={props.layout === 'stack' ? STACK : ROW}
      invalid={props.error !== undefined}
      readOnly={Boolean(props.lock)}
    >
      <span class={ROW_TEXT}>
        <span class={HEADLINE}>
          <Field.Label class={LABEL}>{props.label}</Field.Label>
          <Show when={props.note}>
            {(note) => (
              <span class={NOTE} title={note()}>
                {note()}
              </span>
            )}
          </Show>
        </span>
        <Show when={props.hint}>
          <Field.HelperText class={HINT}>{props.hint}</Field.HelperText>
        </Show>
        <Show when={props.lock}>
          {(reason) => (
            <span class={LOCK}>
              <Icon name="lock" class="size-2.75 shrink-0" />
              {reason()}
            </span>
          )}
        </Show>
        <Field.ErrorText class={ERROR}>{props.error}</Field.ErrorText>
      </span>
      {props.children}
    </Field.Root>
  )
}
