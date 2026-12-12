import {createMemo, createUniqueId, For, Show, useContext, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import type {AnyFieldApi} from '@tanstack/solid-form'
import {createHotkeyRecorder, formatForDisplay, normalizeHotkey} from '@tanstack/solid-hotkeys'
import Lock from 'lucide-solid/icons/lock'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import X from 'lucide-solid/icons/x'
import type {SettingsScope} from '@conciv/protocol'
import {Tooltip} from '@conciv/ui-kit-system'
import {button, useMachine} from '@conciv/ui-kit-system/agent'
import {usePreferences} from '../app/context.js'
import type {Preferences, ShortcutCommand} from './preferences-schema.js'
import {LOCK, NOTE_TEXT} from './settings-ui.js'
import {SettingNote} from './setting-note.js'

type ShortcutEntry = {command: ShortcutCommand; label: string}

type FixedShortcut = {label: string; keys: string[]; when: string}

type ShortcutSection = {title: string; commands: ShortcutEntry[]; fixed: FixedShortcut[]}

const ARROW_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']

export const SHORTCUT_SECTIONS: ShortcutSection[] = [
  {title: 'General', commands: [{command: 'togglePanel', label: 'Open or close conciv'}], fixed: []},
  {
    title: 'Quick terminal',
    commands: [
      {command: 'quickTerminal', label: 'Quick terminal'},
      {command: 'quickNewPane', label: 'New quick terminal pane'},
    ],
    fixed: [],
  },
  {
    title: 'Launcher',
    commands: [{command: 'toggleMagnetic', label: 'Magnet mode'}],
    fixed: [
      {label: 'Move the launcher', keys: ARROW_KEYS, when: 'While the launcher has focus'},
      {label: 'Snap to a corner', keys: ['Shift', ...ARROW_KEYS], when: 'While the launcher has focus'},
      {label: 'Cancel a drag', keys: ['Escape'], when: 'While dragging the launcher'},
    ],
  },
  {
    title: 'Panel size',
    commands: [],
    fixed: [
      {label: 'Panel height', keys: ['ArrowUp', 'ArrowDown'], when: 'On the height handle'},
      {label: 'Panel width', keys: ['ArrowLeft', 'ArrowRight'], when: 'On the width handle'},
      {label: 'Docked panel width', keys: ['ArrowLeft', 'ArrowRight'], when: 'On the docked panel edge'},
      {label: 'Docked panel height', keys: ['ArrowUp', 'ArrowDown'], when: 'On the docked panel edge'},
      {
        label: 'Phone sheet height',
        keys: ['ArrowUp', 'ArrowDown'],
        when: 'On the sheet grabber, Shift for bigger steps',
      },
    ],
  },
]

const SHORTCUT_COMMANDS: ShortcutEntry[] = SHORTCUT_SECTIONS.flatMap((section) => section.commands)

const ROW =
  'flex items-center gap-2.5 min-h-10.5 py-1.5 pe-2 ps-3 data-recording:bg-primary-soft data-recording:shadow-chat-rule-left-accent'
const NAME =
  'flex flex-auto shrink-0 flex-col items-start gap-0.5 p-0 bg-transparent border-none font-chat text-chat-md leading-inherit text-start color-base cursor-pointer focus-ring rounded-chat-chip disabled:cursor-default'
const RECORDING = 'block text-cap-box font-chat-mono text-chat-xs leading-inherit color-primary whitespace-nowrap'
const KEYS = 'flex items-center gap-0.75'
const KBD =
  'inline-grid place-items-center min-w-4.5 pad-optical-0.5 rounded-chat-chip border border-strong border-be-2 bg-hover font-chat-mono text-chat-2xs leading-inherit color-base'
const NONE = 'block text-cap-box text-chat-sm leading-inherit color-faint whitespace-nowrap'
const CLEAR =
  'grid place-items-center size-5.5 shrink-0 rounded-chat-sm bg-transparent border-none color-muted cursor-pointer focus-ring trans-bg hover:bg-active hover:color-base'
const ROW_NOTE = `min-w-0 truncate text-cap-box ${NOTE_TEXT}`
const FIXED_NAME =
  'flex min-w-0 flex-auto flex-col items-start gap-0.5 font-chat text-chat-md leading-inherit color-base'
const FIXED_KEYS = `${KEYS} shrink-0`
const WARN = 'flex items-start pad-optical-2.5 bg-warning-soft text-chat-sm leading-snug color-warning'
const WARN_ACTION =
  'p-0 bg-transparent border-none font-chat text-chat-sm leading-inherit color-base underline underline-offset-2 cursor-pointer focus-ring'

function Keys(props: {hotkey: string}): JSX.Element {
  return (
    <span class={KEYS}>
      <span class="sr-only">{formatForDisplay(props.hotkey, {useSymbols: false})}</span>
      <For each={formatForDisplay(props.hotkey, {parts: true})}>
        {(part) => (
          <kbd class={KBD} aria-hidden="true">
            <span class="block text-cap-box">{part}</span>
          </kbd>
        )}
      </For>
    </span>
  )
}

type ShortcutRowProps = {
  entry: ShortcutEntry
  entries: readonly ShortcutEntry[]
  field: AnyFieldApi
  scope: SettingsScope
}

function readOverrides(field: AnyFieldApi): Preferences['commandShortcuts'] {
  const value: unknown = field.state.value
  if (typeof value !== 'object' || value === null) return {}
  return value
}

function ClearButton(props: {label: string; onClear: () => void}): JSX.Element {
  const service = useMachine({machine: button, props: {type: 'button', action: () => props.onClear()}})
  const api = createMemo(() => button.connect(service, service.normalize))
  return (
    <button {...api().getRootProps()} class={CLEAR} aria-label={`Clear ${props.label}`}>
      <X class="size-3" aria-hidden="true" />
    </button>
  )
}

function SaveButton(props: {onSave: () => void}): JSX.Element {
  const service = useMachine({machine: button, props: {type: 'button', action: () => props.onSave()}})
  const api = createMemo(() => button.connect(service, service.normalize))
  return (
    <button {...api().getRootProps()} class={WARN_ACTION}>
      Save
    </button>
  )
}

function ShortcutRow(props: ShortcutRowProps): JSX.Element {
  const preferences = usePreferences()
  const [state, setState] = createStore<{draft: string | null}>({draft: null})
  let name: HTMLButtonElement | undefined
  const lock = () => preferences.shortcutLock(props.entry.command)
  const readNote = useContext(SettingNote)
  const note = () => readNote('commandShortcuts', props.entry.command)
  const hotkey = () => preferences.shortcut(props.entry.command, props.scope).at(0)
  const clashWith = (candidate: string) => {
    const wanted = normalizeHotkey(candidate)
    return props.entries.find(
      (other) =>
        other.command !== props.entry.command &&
        preferences.shortcut(other.command, props.scope).some((binding) => normalizeHotkey(binding) === wanted),
    )
  }
  const save = (value: string | null, moveFrom?: ShortcutEntry) => {
    const next = {...readOverrides(props.field), [props.entry.command]: value === null ? [] : [value]}
    props.field.handleChange(moveFrom ? {...next, [moveFrom.command]: []} : next)
    setState('draft', null)
    name?.focus()
  }
  const recorder = createHotkeyRecorder({
    recordBy: 'key',
    onRecord: (recorded) => {
      if (clashWith(recorded)) setState('draft', recorded)
      else save(recorded)
    },
    onCancel: () => setState('draft', null),
    onClear: () => save(null),
  })
  const recording = () => recorder.isRecording() || state.draft !== null
  const clash = () => (state.draft === null ? undefined : clashWith(state.draft))
  const cancel = () => {
    recorder.cancelRecording()
    setState('draft', null)
    name?.focus()
  }
  const service = useMachine({
    machine: button,
    props: {
      type: 'button',
      get disabled() {
        return Boolean(lock())
      },
      action: () => (recording() ? cancel() : recorder.startRecording()),
    },
  })
  const api = createMemo(() => button.connect(service, service.normalize))
  const onKeyDown = (event: KeyboardEvent) => {
    if (!recording() || event.key !== 'Escape') return
    event.stopPropagation()
    cancel()
  }
  return (
    <>
      <div class={ROW} data-recording={recording() ? '' : undefined} onKeyDown={onKeyDown}>
        <button
          {...api().getRootProps()}
          ref={(element) => {
            name = element
          }}
          class={NAME}
          aria-pressed={recording()}
          aria-description={recording() ? 'Press keys, Esc to cancel' : 'Press to record a new shortcut'}
        >
          <span class="block text-cap-box">{props.entry.label}</span>
          <Show when={lock()}>
            {(reason) => (
              <span class={LOCK}>
                <Lock class="size-2.75 shrink-0" aria-hidden="true" />
                {reason()}
              </span>
            )}
          </Show>
        </button>
        <Show when={note()}>
          {(text) => (
            <Tooltip.Root>
              <Tooltip.Trigger
                asChild={(triggerProps) => (
                  <span {...triggerProps()} class={ROW_NOTE}>
                    {text()}
                  </span>
                )}
              />
              <Tooltip.Content>{text()}</Tooltip.Content>
            </Tooltip.Root>
          )}
        </Show>
        <Show
          when={!recording()}
          fallback={
            <Show when={state.draft} fallback={<span class={RECORDING}>Press keys, Esc to cancel</span>}>
              {(draft) => <Keys hotkey={draft()} />}
            </Show>
          }
        >
          <Show when={hotkey()} fallback={<span class={NONE}>Add shortcut</span>}>
            {(value) => (
              <>
                <Keys hotkey={value()} />
                <Show when={!lock()}>
                  <ClearButton label={props.entry.label} onClear={() => save(null)} />
                </Show>
              </>
            )}
          </Show>
        </Show>
      </div>
      <Show when={clash()}>
        {(other) => (
          <div class={WARN} role="status" onKeyDown={onKeyDown}>
            <TriangleAlert class="icon-line shrink-0" aria-hidden="true" />
            <span class="flex-1">
              {formatForDisplay(state.draft ?? '')} is also <b class="font-medium color-base">{other().label}</b>
              <Show
                when={!preferences.shortcutLock(other().command)}
                fallback=", set by this project, so it cannot move. Pick other keys."
              >
                . Saving moves it here. <SaveButton onSave={() => save(state.draft, other())} />
              </Show>
            </span>
          </div>
        )}
      </Show>
    </>
  )
}

type ShortcutsListProps = {
  section: ShortcutSection
  field: AnyFieldApi
  scope: SettingsScope
}

function FixedRow(props: {shortcut: FixedShortcut}): JSX.Element {
  const labelId = createUniqueId()
  return (
    <div class={ROW} role="group" aria-labelledby={labelId}>
      <span class={FIXED_NAME}>
        <span id={labelId} class="block text-cap-box">
          {props.shortcut.label}
        </span>
        <span class={NOTE_TEXT}>{props.shortcut.when}</span>
      </span>
      <span class={FIXED_KEYS}>
        <For each={props.shortcut.keys}>{(hotkey) => <Keys hotkey={hotkey} />}</For>
      </span>
    </div>
  )
}

export function ShortcutsList(props: ShortcutsListProps): JSX.Element {
  return (
    <>
      <For each={props.section.commands}>
        {(entry) => <ShortcutRow entry={entry} entries={SHORTCUT_COMMANDS} field={props.field} scope={props.scope} />}
      </For>
      <For each={props.section.fixed}>{(shortcut) => <FixedRow shortcut={shortcut} />}</For>
    </>
  )
}
