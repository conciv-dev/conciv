import {Error} from './error.js'
import {type JSX, onMount} from 'solid-js'
import {storyErrors} from '@conciv/errors'
import {storyConnection} from '@internal/test-utils'
import {ChatProvider} from '../../store/chat-context.js'
import {type Chat, createChat} from '@conciv/client/solid'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'

const meta: Meta = {title: 'ui-kit-chat/primitives/Error'}
export default meta
type Story = StoryObj

function ErrorApp(props: {expose: (chat: Chat) => void}): JSX.Element {
  const chat = createChat({
    threadId: 'error',
    connection: storyConnection({
      shouldError: true,
      error: storyErrors.SAMPLE_FAILURE({detail: 'Stream failed: 500'}),
    }),
  })
  onMount(() => props.expose(chat))
  return (
    <ChatProvider chat={chat}>
      <Error.Root class="text-[0.75rem] color-error flex gap-2 items-center">
        <Error.Message />
      </Error.Root>
    </ChatProvider>
  )
}

export const ShowsRunError: Story = {
  render: () => {
    let chat: Chat | undefined
    return (
      <div>
        <button type="button" onClick={() => void chat?.sendMessage('go')}>
          run
        </button>
        <ErrorApp
          expose={(value) => {
            chat = value
          }}
        />
      </div>
    )
  },
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    await userEvent.click(c.getByText('run'))
    await waitFor(() => expect(c.getByText(/Stream failed: 500/)).toBeVisible(), {timeout: 4000})
  },
}
