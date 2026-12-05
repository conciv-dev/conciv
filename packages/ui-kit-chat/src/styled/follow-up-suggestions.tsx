import {type JSX} from 'solid-js'
import {Thread as ThreadPrimitive} from '../primitives/thread/thread.js'
import type {SuggestionData} from '../primitives/suggestion/suggestion.js'
import {FOCUS} from './classes.js'

const PILL = `rounded-chat-pill border border-chat-line pad-optical-1.25 text-chat-md text-chat-text-2 bg-chat-bg cursor-pointer transition-colors duration-140 ease-chat hover:bg-chat-fill-strong hover:text-chat-text-hi ${FOCUS}`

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
