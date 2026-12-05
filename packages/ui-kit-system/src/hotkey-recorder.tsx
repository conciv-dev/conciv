import {createMemo, createUniqueId, For, Show, splitProps, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {useFieldContext} from '@ark-ui/solid/field'
import {Toggle} from '@ark-ui/solid/toggle'
import {
  createHotkeyRecorder,
  detectPlatform,
  formatForDisplay,
  LINUX_MODIFIER_LABELS,
  MAC_MODIFIER_LABELS,
  MAC_MODIFIER_SYMBOLS,
  normalizeHotkey,
  parseHotkey,
  WINDOWS_MODIFIER_LABELS,
  type CanonicalModifier,
} from '@tanstack/solid-hotkeys'
import TriangleAlert from 'lucide-solid/icons/triangle-alert'
import X from 'lucide-solid/icons/x'
import {Button, ButtonLabel} from './button.js'
import {TooltipIconButton} from './tooltip-icon-button.js'
import {CAP_TEXT} from './cap-text.js'

const ROW = 'flex items-center gap-2'
const KEYS = 'flex items-center gap-1'
const KBD =
  'inline-grid place-items-center min-w-5.5 pad-optical-0.5 rounded-[0.25rem] bg-chat-fill font-chat-mono text-[0.6875rem] text-chat-text-hi [border:1px_solid_var(--chat-line-2)] [border-block-end-width:2px]'
const EMPTY = 'text-cap-box text-[0.75rem] text-chat-text-3'
const PANEL =
  'flex flex-col gap-2.5 p-3 rounded-chat-surface-md [border:1px_solid_var(--chat-accent)] bg-chat-accent-08 anim-pop'
const CAPTURE =
  'grid place-items-center pad-optical-3.25 rounded-chat-surface-sm [border:1px_dashed_var(--chat-line-2)] font-chat-mono text-[0.75rem] text-chat-text-hi focus-ring'
const MODIFIERS = 'flex items-center gap-1'
const MODIFIER =
  'inline-grid place-items-center min-w-8 pad-optical-1.75 rounded-chat-surface-sm bg-transparent [border:1px_solid_var(--chat-line-2)] font-chat-mono text-[0.6875rem] text-chat-text-2 cursor-pointer trans-cbb focus-ring data-[state=on]:bg-chat-accent data-[state=on]:border-chat-accent data-[state=on]:text-chat-on-accent'
const WARNING = 'flex items-start gap-1.5 text-[0.75rem] leading-snug text-chat-warn'
const ACTIONS = 'flex items-center justify-end gap-1.5'

const MODIFIER_ORDER: CanonicalModifier[] = ['Meta', 'Control', 'Alt', 'Shift']
const MODIFIER_FLAG: Record<CanonicalModifier, 'meta' | 'ctrl' | 'alt' | 'shift'> = {
  Meta: 'meta',
  Control: 'ctrl',
  Alt: 'alt',
  Shift: 'shift',
}

type HotkeyRecorderProps = {
  value: string | null
  onValueChange?: (value: string | null) => void
  conflict?: (hotkey: string) => string | undefined
  disabled?: boolean
  readOnly?: boolean
}

export function HotkeyRecorder(props: HotkeyRecorderProps): JSX.Element {
  const [local] = splitProps(props, ['value', 'onValueChange', 'conflict', 'disabled', 'readOnly'])
  const field = useFieldContext()
  const platform = detectPlatform()
  const recordTextId = createUniqueId()
  const [state, setState] = createStore<{draft: string | null | undefined}>({draft: undefined})
  let changeButton: HTMLButtonElement | undefined
  let capture: HTMLDivElement | undefined
  const close = () => {
    setState('draft', undefined)
    changeButton?.focus()
  }
  const recorder = createHotkeyRecorder({
    recordBy: 'key',
    onRecord: (hotkey) => setState('draft', hotkey),
    onCancel: close,
    onClear: () => {
      local.onValueChange?.(null)
      close()
    },
  })
  const disabled = () => local.disabled ?? field?.().disabled
  const editable = () => !disabled() && !(local.readOnly ?? field?.().readOnly)
  const editing = () => state.draft !== undefined
  const parsedDraft = createMemo(() => (typeof state.draft === 'string' ? parseHotkey(state.draft) : undefined))
  const warning = () => (typeof state.draft === 'string' ? local.conflict?.(state.draft) : undefined)
  const modifierLabel = (modifier: CanonicalModifier): string =>
    platform === 'mac'
      ? MAC_MODIFIER_SYMBOLS[modifier]
      : (platform === 'windows' ? WINDOWS_MODIFIER_LABELS : LINUX_MODIFIER_LABELS)[modifier]
  const modifierName = (modifier: CanonicalModifier): string =>
    platform === 'mac'
      ? MAC_MODIFIER_LABELS[modifier]
      : (platform === 'windows' ? WINDOWS_MODIFIER_LABELS : LINUX_MODIFIER_LABELS)[modifier]
  const start = () => {
    setState('draft', null)
    recorder.startRecording()
    capture?.focus()
  }
  const finish = (value: string | null | undefined) => {
    recorder.stopRecording()
    if (value !== undefined) local.onValueChange?.(value)
    close()
  }
  const toggle = (modifier: CanonicalModifier) => {
    const parsed = parsedDraft()
    if (!parsed) return
    const flag = MODIFIER_FLAG[modifier]
    const flags = {ctrl: parsed.ctrl, alt: parsed.alt, shift: parsed.shift, meta: parsed.meta, [flag]: !parsed[flag]}
    const chord = parsed.code === undefined ? {key: parsed.key, ...flags} : {code: parsed.code, ...flags}
    setState('draft', normalizeHotkey(chord))
  }
  return (
    <div
      class="flex flex-col gap-2 min-w-0"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && editing()) finish(undefined)
      }}
    >
      <div class={ROW} classList={{'opacity-50': Boolean(disabled())}}>
        <Show when={local.value} fallback={<span class={EMPTY}>Not set</span>}>
          {(value) => <Keys hotkey={value()} />}
        </Show>
        <Show when={editable()}>
          <Button
            ref={(element) => {
              changeButton = element
            }}
            variant="outline"
            size="sm"
            id={field?.().ids.control}
            aria-labelledby={field ? `${recordTextId} ${field().ids.label}` : undefined}
            aria-describedby={field?.().ariaDescribedby}
            aria-expanded={editing()}
            onClick={start}
          >
            <ButtonLabel id={recordTextId}>{local.value ? 'Change' : 'Record'}</ButtonLabel>
          </Button>
          <Show when={local.value}>
            <TooltipIconButton tooltip="Clear shortcut" size="icon-sm" onClick={() => finish(null)}>
              <X aria-hidden="true" />
            </TooltipIconButton>
          </Show>
        </Show>
      </div>
      <Show when={editing()}>
        <div class={PANEL}>
          <div
            ref={(element) => {
              capture = element
            }}
            tabindex="-1"
            class={CAPTURE}
            aria-live="polite"
          >
            <Show
              when={state.draft}
              fallback={<span class="text-cap-box text-chat-text-2">Press a shortcut. Esc cancels.</span>}
            >
              {(draft) => <Keys hotkey={draft()} />}
            </Show>
          </div>
          <Show when={parsedDraft()}>
            {(parsed) => (
              <div class={MODIFIERS} role="group" aria-label="Modifiers">
                <For each={MODIFIER_ORDER}>
                  {(modifier) => (
                    <Toggle.Root
                      class={MODIFIER}
                      pressed={parsed()[MODIFIER_FLAG[modifier]]}
                      onPressedChange={() => toggle(modifier)}
                      aria-label={modifierName(modifier)}
                    >
                      <span class={CAP_TEXT}>{modifierLabel(modifier)}</span>
                    </Toggle.Root>
                  )}
                </For>
              </div>
            )}
          </Show>
          <Show when={warning()}>
            {(message) => (
              <p class={WARNING} role="status">
                <TriangleAlert class="icon-line shrink-0" aria-hidden="true" />
                <span>{message()}</span>
              </p>
            )}
          </Show>
          <div class={ACTIONS}>
            <Button variant="ghost" size="sm" onClick={() => finish(undefined)}>
              Cancel
            </Button>
            <Button size="sm" disabled={typeof state.draft !== 'string'} onClick={() => finish(state.draft)}>
              Save
            </Button>
          </div>
        </div>
      </Show>
    </div>
  )
}

function Keys(props: {hotkey: string}): JSX.Element {
  const parts = () => formatForDisplay(props.hotkey, {parts: true})
  return (
    <span class={KEYS}>
      <span class="sr-only">{formatForDisplay(props.hotkey, {useSymbols: false})}</span>
      <For each={parts()}>
        {(part) => (
          <kbd class={KBD} aria-hidden="true">
            <span class={CAP_TEXT}>{part}</span>
          </kbd>
        )}
      </For>
    </span>
  )
}
