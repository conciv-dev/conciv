import {For, onCleanup, Show, type JSX} from 'solid-js'
import {z} from 'zod'
import {usePlugin} from '@conciv/frontend-plugin-api'
import {sceneToScreen} from './coords.js'
import type {CommentRow} from './rows.js'
import {useComments} from './comments.js'

type DragPromptProps = {
  source: string | undefined
  anchor: () => HTMLElement | undefined
  open: boolean
  onDisconnect: () => void
  onKeep: () => void
  onCancel: () => void
}

function DragPrompt(props: DragPromptProps): JSX.Element {
  const ui = usePlugin().ui
  return (
    <ui.Popover
      anchor={props.anchor}
      open={props.open}
      onOpenChange={(open) => open || props.onCancel()}
      label="Pin drift"
    >
      <div class="optical-inset-1 text-chat-sm leading-5 flex flex-col min-w-45 pointer-events-auto">
        <Show when={props.source}>
          {(source) => (
            <h2 class="px-optical-inset text-chat-xs color-muted font-chat-mono py-0.5">
              <span class="text-cap-box block">{source()}</span>
            </h2>
          )}
        </Show>
        <ui.Button variant="ghost" size="small" class="justify-start" onClick={() => props.onDisconnect()}>
          Disconnect from source
        </ui.Button>
        <ui.Button variant="ghost" size="small" class="justify-start" onClick={() => props.onKeep()}>
          Keep link, accept drift
        </ui.Button>
        <ui.Button variant="ghost" size="small" class="justify-start" onClick={() => props.onCancel()}>
          Cancel
        </ui.Button>
      </div>
    </ui.Popover>
  )
}

type CommentStatus = CommentRow['status']

const STATUS_FILL: Record<CommentStatus, string> = {
  open: 'bg-primary',
  resolved: 'bg-success',
  drifted: 'bg-warning',
  orphaned: 'bg-current color-faint',
}

const PIN_BASE = 'h-11 rounded-full cursor-grab touch-none pointer-events-auto focus-ring'
const PIN = `${PIN_BASE} w-11 grid place-items-center`
const PIN_TAGGED = `${PIN_BASE} flex gap-1 items-center ps-2.5 pe-1`
const PIN_MARK = 'relative size-6 rounded-full rounded-bl-none border-2 border-current color-base shadow-sm'
const PIN_FILL = 'absolute inset-0 rounded-full rounded-bl-none'
const UNREAD_HALO = 'absolute -top-1.5 -right-1.5 size-3.5 rounded-chat-pill bg-base p-0.5'
const UNREAD_DOT = 'block size-full rounded-chat-pill bg-primary'

const ANCHOR_TAG =
  'font-chat-mono text-chat-micro color-muted bg-base border border-base rounded-chat-surface-sm pad-optical-0.5 whitespace-nowrap'

const AnchorLine = z.object({source: z.object({line: z.number().nullable().optional()})})

const authorLabel = (kind: CommentRow['authorKind'] | undefined): string =>
  kind === 'ai' ? 'AI' : kind === 'human' ? 'Human' : 'Unknown'

const pinLabel = (comment: CommentRow | undefined, status: CommentStatus, unread: boolean): string =>
  `${authorLabel(comment?.authorKind)} comment, ${status}${unread ? ', unread' : ''}`

const basename = (path: string): string => path.split('/').pop() ?? path

const anchorLabel = (comment: CommentRow | undefined): string | undefined => {
  if (!comment?.anchorFile) return undefined
  const parsed = AnchorLine.safeParse(comment.anchor)
  const line = parsed.success ? parsed.data.source.line : null
  return line == null ? basename(comment.anchorFile) : `${basename(comment.anchorFile)}:${line}`
}

export function PinsLayer(): JSX.Element {
  const ui = usePlugin().ui
  const model = useComments()
  const drag = model.drag
  const promptSource = (): string | undefined => {
    const cid = drag.promptCid()
    return cid === undefined ? undefined : anchorLabel(model.findRoot(cid))
  }

  return (
    <>
      <Show when={model.viewport()}>
        {(view) => (
          <For each={model.pins()}>
            {(pin) => {
              const comment = (): CommentRow | undefined => model.findRoot(pin.cid)
              const status = (): CommentStatus => comment()?.status ?? 'open'
              const label = (): string => pinLabel(comment(), status(), model.isUnread(pin.cid))
              const tag = (): string | undefined => anchorLabel(comment())
              const position = (): {x: number; y: number} => {
                const scene = drag.scenePosition(pin)
                return sceneToScreen(view(), scene.x, scene.y)
              }
              onCleanup(() => model.registerPin(pin.cid, undefined))
              return (
                <div
                  class="left-0 top-0 absolute"
                  style={{transform: `translate(calc(${position().x}px - 1.375rem), calc(${position().y}px - 50%))`}}
                >
                  <ui.Tooltip value={label()}>
                    <button
                      type="button"
                      ref={(button) => model.registerPin(pin.cid, button)}
                      aria-label={label()}
                      class={tag() ? PIN_TAGGED : PIN}
                      onPointerDown={(event) => drag.grab(view(), pin, event)}
                      onPointerMove={(event) => drag.follow(view(), pin, event)}
                      onPointerUp={(event) => drag.drop(pin, comment(), event)}
                      onPointerCancel={(event) => drag.abandon(pin, event)}
                      onClick={(event) => event.detail === 0 && model.toggleThread(pin.cid)}
                      onKeyDown={(event) => event.key === 'Escape' && event.currentTarget.blur()}
                    >
                      <span class={PIN_MARK}>
                        <span class={`${PIN_FILL}  ${STATUS_FILL[status()]}`} />
                        <Show when={model.isUnread(pin.cid)}>
                          <span class={UNREAD_HALO} aria-hidden="true">
                            <span class={UNREAD_DOT} />
                          </span>
                        </Show>
                      </span>
                      <Show when={tag()}>
                        {(text) => (
                          <span class={ANCHOR_TAG}>
                            <span class="text-cap-box block">{text()}</span>
                          </span>
                        )}
                      </Show>
                    </button>
                  </ui.Tooltip>
                </div>
              )
            }}
          </For>
        )}
      </Show>
      <DragPrompt
        source={promptSource()}
        anchor={drag.promptAnchor}
        open={drag.prompting()}
        onDisconnect={drag.disconnect}
        onKeep={drag.keep}
        onCancel={drag.cancel}
      />
    </>
  )
}
