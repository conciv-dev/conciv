import {createMemo, Match, Show, Switch, type JSX} from 'solid-js'
import {createElementSize} from '@solid-primitives/resize-observer'
import {useQuery} from '@conciv/client'
import type {UiMenuEntry} from '@conciv/frontend-plugin-api'
import {sessionOptions, type DetailsDeps, type Navigation} from './details-deps.js'
import {LogDetails} from './log-details.js'
import {levelLabel, readMessage} from './log-rows.js'
import {RunDetails} from './run-details.js'
import {STATUS_LABEL} from './run-rows.js'
import {SessionDetails} from './session-details.js'
import {readTargetKey, showLogsMatching, type DetailsSection, type Step, type Target, type View} from './view-state.js'

export function openDetails(view: View, section: DetailsSection, target: Target, list: readonly Target[]): void {
  view.set('details', section, [{target, list: [...list], focus: 'open'}])
}

const SHORT_NAME_LENGTH = 40

function shortened(text: string): string {
  const characters = [...text]
  if (characters.length <= SHORT_NAME_LENGTH) return text
  return `${characters
    .slice(0, SHORT_NAME_LENGTH - 1)
    .join('')
    .trimEnd()}…`
}

function useShortName(deps: () => DetailsDeps, target: () => Target | undefined): () => string {
  const sessionId = () => {
    const current = target()
    return current?.kind === 'session' ? current.id : undefined
  }
  const session = useQuery(() => ({
    ...sessionOptions(deps().rpc, sessionId() ?? ''),
    enabled: sessionId() !== undefined,
  }))
  return () => {
    const current = target()
    if (current === undefined) return ''
    if (current.kind === 'log') return `${levelLabel(current.row.level)} log`
    if (current.kind === 'run') return `${STATUS_LABEL[current.run.status]} run`
    if (!session.isSuccess) return 'Session'
    return shortened(session.data?.title ?? 'Untitled session')
  }
}

function menuFor(deps: DetailsDeps, target: Target, navigation: Navigation): UiMenuEntry[] {
  if (target.kind === 'log')
    return [
      {label: 'Copy log as JSON', icon: 'copy', onSelect: () => deps.host.copy(JSON.stringify(target.row), 'the log')},
      {label: 'Copy id', icon: 'copy', onSelect: () => deps.host.copy(target.row.id, 'the log id')},
      {label: 'Show only this message', icon: 'search', onSelect: () => navigation.showOnly(readMessage(target.row))},
    ]
  if (target.kind === 'run')
    return [
      {
        label: 'Open the session in chat',
        icon: 'message-square',
        onSelect: () => deps.host.openSession(target.run.sessionId),
      },
      {label: 'Copy run id', icon: 'copy', onSelect: () => deps.host.copy(target.run.runId, 'the run id')},
    ]
  return [{label: 'Copy session id', icon: 'copy', onSelect: () => deps.host.copy(target.id, 'the session id')}]
}

function Header(props: {
  deps: DetailsDeps
  name: string
  steps: readonly Step[]
  onBack: () => void
  onStep: (target: Target) => void
  navigation: Navigation
}): JSX.Element {
  const top = () => props.steps.at(-1)
  const previousStep = () => props.steps.at(-2)
  const backName = useShortName(
    () => props.deps,
    () => previousStep()?.target,
  )
  const neighbours = createMemo(() => {
    const step = top()
    if (step === undefined) return {previous: undefined, next: undefined}
    const index = step.list.findIndex((target) => readTargetKey(target) === readTargetKey(step.target))
    return {
      previous: index > 0 ? step.list[index - 1] : undefined,
      next: index >= 0 ? step.list[index + 1] : undefined,
    }
  })
  let toolbar: HTMLDivElement | undefined
  const go = (direction: 'previous' | 'next') => {
    const target = neighbours()[direction]
    if (target === undefined) return
    props.onStep(target)
    if (neighbours()[direction] !== undefined) return
    const other = direction === 'next' ? 'Previous' : 'Next'
    toolbar?.querySelector<HTMLButtonElement>(`button[aria-label="${other}"]:not(:disabled)`)?.focus()
  }
  const stepWithKeys = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    go(event.key === 'ArrowUp' ? 'previous' : 'next')
  }
  return (
    <div
      ref={(node) => {
        toolbar = node
      }}
      role="toolbar"
      aria-label="Details"
      class="flex flex-1 gap-1 min-w-0 items-center"
      onKeyDown={stepWithKeys}
    >
      <Show when={previousStep()}>
        <props.deps.ui.Button
          size="small"
          variant="ghost"
          icon="chevron-left"
          class="shrink-0 max-w-[45%] -ms-2.5"
          onClick={props.onBack}
        >
          <span class="sr-only">Back to </span>
          <span class="min-w-0 truncate">{backName()}</span>
        </props.deps.ui.Button>
        <span aria-hidden="true" class="text-chat-text-3">
          ›
        </span>
      </Show>
      <span class="text-sm text-chat-text-hi font-semibold flex-1 min-w-0 truncate">{props.name}</span>
      <props.deps.ui.Tooltip value="Previous">
        <props.deps.ui.IconButton
          icon="arrow-up"
          label="Previous"
          size="small"
          disabled={neighbours().previous === undefined}
          onClick={() => go('previous')}
        />
      </props.deps.ui.Tooltip>
      <props.deps.ui.Tooltip value="Next">
        <props.deps.ui.IconButton
          icon="arrow-down"
          label="Next"
          size="small"
          disabled={neighbours().next === undefined}
          onClick={() => go('next')}
        />
      </props.deps.ui.Tooltip>
      <Show when={top()} keyed>
        {(step) => (
          <props.deps.ui.Menu
            label="More actions"
            icon="ellipsis"
            placement="bottom-end"
            items={menuFor(props.deps, step.target, props.navigation)}
          />
        )}
      </Show>
    </div>
  )
}

function isListRow(area: HTMLElement | undefined, target: EventTarget): boolean {
  return target instanceof Element && area?.contains(target) === true && target.closest('tbody > tr') !== null
}

export function DetailsDrawer(props: {deps: DetailsDeps; section: DetailsSection; children: JSX.Element}): JSX.Element {
  let area: HTMLDivElement | undefined
  const size = createElementSize(() => area)
  const steps = () => props.deps.view.state.details[props.section]
  const height = createMemo(
    (previous: number) => (previous > 0 && steps().length > 0 ? previous : Math.round(size.height ?? 0)),
    0,
  )
  const set = (next: Step[]) => props.deps.view.set('details', props.section, next)
  const shown = createMemo((previous: Step | undefined) => steps().at(-1) ?? previous)
  const shortName = useShortName(
    () => props.deps,
    () => shown()?.target,
  )
  const navigation: Navigation = {
    follow: (target, list) => set([...steps(), {target, list: [...list], focus: 'title'}]),
    showOnly: (text) => {
      set([])
      showLogsMatching(props.deps.view, text)
    },
  }
  const back = () => {
    const previous = steps().at(-2)
    if (previous === undefined) return
    set([...steps().slice(0, -2), {...previous, focus: 'title'}])
  }
  const step = (target: Target) => {
    const top = steps().at(-1)
    if (top === undefined) return
    set([...steps().slice(0, -1), {target, list: top.list, focus: 'stay'}])
  }
  return (
    <div
      ref={(node) => {
        area = node
      }}
      class="flex flex-1 flex-col min-h-0 relative overflow-hidden isolate"
    >
      {props.children}
      <Show when={height()} keyed>
        {(full) => (
          <props.deps.ui.Drawer
            open={steps().length > 0}
            onOpenChange={(open) => {
              if (!open) set([])
            }}
            onInteractOutside={(event) => {
              if (isListRow(area, event.detail.target)) event.preventDefault()
            }}
            label={shortName()}
            actions={
              <Header
                deps={props.deps}
                name={shortName()}
                steps={steps()}
                onBack={back}
                onStep={step}
                navigation={navigation}
              />
            }
            snapPoints={[`${Math.round(full / 2)}px`, `${full}px`]}
            contained
          >
            <Show when={shown()}>
              {(current) => (
                <div class="flex flex-col gap-3 min-w-0">
                  <Show when={current()} keyed>
                    {(view) => (
                      <Switch>
                        <Match when={view.target.kind === 'log' && view.target} keyed>
                          {(target) => (
                            <LogDetails
                              deps={props.deps}
                              target={target}
                              focusTitle={view.focus === 'title'}
                              navigation={navigation}
                            />
                          )}
                        </Match>
                        <Match when={view.target.kind === 'run' && view.target} keyed>
                          {(target) => (
                            <RunDetails
                              deps={props.deps}
                              target={target}
                              focusTitle={view.focus === 'title'}
                              navigation={navigation}
                            />
                          )}
                        </Match>
                        <Match when={view.target.kind === 'session' && view.target} keyed>
                          {(target) => (
                            <SessionDetails
                              deps={props.deps}
                              target={target}
                              focusTitle={view.focus === 'title'}
                              navigation={navigation}
                            />
                          )}
                        </Match>
                      </Switch>
                    )}
                  </Show>
                </div>
              )}
            </Show>
          </props.deps.ui.Drawer>
        )}
      </Show>
    </div>
  )
}
