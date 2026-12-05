import {createLink} from '@tanstack/solid-router'
import {Anchor} from '@conciv/ui-kit-system'

export const Link = createLink(Anchor)

export const OUTLINE_LINK =
  'inline-flex items-center justify-center gap-1.5 py-1.25 px-3 font-chat text-[0.8125rem] leading-5 text-chat-text bg-chat-fill hover:bg-chat-fill-strong border border-solid border-chat-line rounded-chat-surface-md cursor-pointer trans-btn focus-ring'
