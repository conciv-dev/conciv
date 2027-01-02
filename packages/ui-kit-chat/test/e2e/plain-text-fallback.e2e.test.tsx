import type {JSX} from 'solid-js'
import {describe, expect, test} from 'vitest'
import {createChat} from '@conciv/client/solid'
import {Thread} from '../../src/styled/thread.js'
import {storyConnection} from '@internal/test-utils'
import {render, screen} from '@solidjs/testing-library'
import {ChatProvider} from '../../src/store/chat-context.js'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import {CodeBlock, CodeBlockContent} from '../../src/tools/styled/code-block.js'

describe('a reader opens a thread whose renderers have not loaded', () => {
  test('the reply and the code are readable while the lazy renderers are still in flight', () => {
    const reply = 'The renderer has not landed yet and this sentence is readable anyway.'
    const script = 'const unresolved = true'
    const seeded: ChatMessage[] = [
      {id: 'question-1', role: 'user', parts: [{type: 'text', content: 'Does the thread show its text?'}]},
      {id: 'reply-1', role: 'assistant', parts: [{type: 'text', content: reply}]},
    ]
    const ThreadApp = (): JSX.Element => {
      const chat = createChat({
        threadId: 'plain-text-fallback',
        connection: storyConnection(),
        initialMessages: seeded,
      })
      return (
        <div style={{height: '400px', width: '600px'}}>
          <ChatProvider chat={chat}>
            <Thread>
              <Thread.Viewport>
                <Thread.Messages />
                <CodeBlock label="script.ts" text={script}>
                  <CodeBlockContent file={{name: 'script.ts', contents: script}} />
                </CodeBlock>
              </Thread.Viewport>
            </Thread>
          </ChatProvider>
        </div>
      )
    }

    render(() => <ThreadApp />)

    expect(screen.getByText(reply)).toBeVisible()
    expect(screen.getByText(script)).toBeVisible()
  })
})
