import {type JSX} from 'solid-js'
import {Thread as ThreadPrimitive} from '../primitives/thread/thread.js'
import type {SuggestionData} from '../primitives/suggestion/suggestion.js'
import {FOCUS} from './classes.js'

const PILL = `rounded-[var(--chat-radius-pill)] [border:1px_solid_var(--chat-line)] pad-optical-1.25 text-[length:var(--chat-text-md)] [color:var(--chat-text-2)] [background:var(--chat-bg)] cursor-pointer [transition:background_140ms_var(--chat-ease),color_140ms_var(--chat-ease)] hover:[background:var(--chat-fill-strong)] hover:[color:var(--chat-text-hi)] ${FOCUS}`

export function FollowUpSuggestions(props: {suggestions: SuggestionData[]}): JSX.Element {
  return (
    <ThreadPrimitive.If empty={false} running={false}>
      <div class="flex flex-wrap gap-2 min-h-8 items-center justify-center anim-presence-in">
        <ThreadPrimitive.Suggestions each={props.suggestions}>
          {(suggestion) => (
            <ThreadPrimitive.Suggestion prompt={suggestion().prompt} send class={PILL}>
              <span class="text-cap-box block">{suggestion().prompt}</span>
            </ThreadPrimitive.Suggestion>
          )}
        </ThreadPrimitive.Suggestions>
      </div>
    </ThreadPrimitive.If>
  )
}
