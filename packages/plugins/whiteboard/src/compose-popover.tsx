import type {JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {usePlugin} from '@conciv/frontend-plugin-api'
import {useCommentCompose} from './comment-compose.js'
import type {ElementRect} from '@conciv/frontend-plugin-api/grab'

export function ComposePopover(props: {anchor: ElementRect}): JSX.Element {
  const ui = usePlugin().ui
  const {answer} = useCommentCompose()
  const [state, setState] = createStore<{text: string; anchor: HTMLElement | undefined}>({
    text: '',
    anchor: undefined,
  })
  const cancel = (): void => answer('')
  const submit = (): void => answer(state.text)
  return (
    <>
      <div
        ref={(element) => setState('anchor', element)}
        class="pointer-events-none fixed"
        style={{
          left: `${props.anchor.x}px`,
          top: `${props.anchor.y}px`,
          width: `${props.anchor.width}px`,
          height: `${props.anchor.height}px`,
        }}
      />
      <ui.Popover
        anchor={() => state.anchor}
        open={state.anchor !== undefined}
        onOpenChange={(open) => open || cancel()}
        label="New comment"
      >
        <div class="flex flex-col gap-2 w-2xs pointer-events-auto">
          <ui.TextInput
            label="Comment"
            placeholder="Add a comment"
            autofocus
            value={state.text}
            onInput={(text) => setState('text', text)}
            onSubmit={submit}
          />
          <div class="flex gap-2 justify-end">
            <ui.Button variant="ghost" onClick={cancel}>
              Cancel
            </ui.Button>
            <ui.Button variant="contrast" onClick={submit}>
              Add comment
            </ui.Button>
          </div>
        </div>
      </ui.Popover>
    </>
  )
}
