import type {HistoryCommand} from '@conciv/protocol/schema/browser-tab'

type HeldHistory = {
  readonly asked: Promise<void>
  readonly release: () => void
  readonly read: () => Promise<{commands: HistoryCommand[]}>
}

export function heldHistory(href: string): HeldHistory {
  const asked = Promise.withResolvers<void>()
  const answer = Promise.withResolvers<void>()
  return {
    asked: asked.promise,
    release: () => answer.resolve(),
    read: async () => {
      asked.resolve()
      await answer.promise
      return {
        commands: [
          {type: 'entry', index: 0, href, state: {}},
          {type: 'index', index: 0},
        ],
      }
    },
  }
}

export function keptDraft(text: string): {
  text: string
  selectionStart: number
  selectionEnd: number
  attachments: []
} {
  return {text, selectionStart: text.length, selectionEnd: text.length, attachments: []}
}
