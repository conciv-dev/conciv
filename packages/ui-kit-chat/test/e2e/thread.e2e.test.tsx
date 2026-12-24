import {render} from '@solidjs/testing-library'
import {type JSX} from 'solid-js'
import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {createChat, type Chat} from '@conciv/client/chat'
import type {ChatEvent} from '@conciv/types/chat-event-types'
import {createReasoningChunks, createTextChunks, createToolCallChunks, storyConnection} from '@internal/test-utils'
import {ChatProvider} from '../../src/store/chat-context.js'
import {Thread} from '../../src/styled/thread.js'
import '../fixtures/code-block-viewport.css'

describe('a reader folds a finished trace', () => {
  const ANSWER = 'Every step is done and nothing is left to check.'
  const ASK = 'scan the tree'

  function scanChunks(step: number): ChatEvent[] {
    return createToolCallChunks(
      'shell',
      {command: `scan the tree, pass ${step}`},
      {toolCallId: `scan-${step}`, result: 'no matches'},
    )
  }

  function threadChat(): Chat {
    return createChat({
      threadId: 'thread',
      connection: storyConnection({
        chunks: [
          ...createReasoningChunks('Reading every module before the scan'),
          ...[0, 1, 2, 3, 4, 5].flatMap(scanChunks),
          ...createTextChunks(ANSWER),
        ],
      }),
    })
  }

  function ThreadApp(): JSX.Element {
    const chat = threadChat()
    return (
      <div class="h-sm w-sm overflow-hidden">
        <button type="button" onClick={() => void chat.sendMessage(ASK)}>
          ask
        </button>
        <ChatProvider chat={chat}>
          <Thread>
            <Thread.Viewport>
              <Thread.Messages />
            </Thread.Viewport>
          </Thread>
        </ChatProvider>
      </div>
    )
  }

  test('the newest line stays on screen and the thread stops offering the latest', async () => {
    render(() => <ThreadApp />)
    await page.getByRole('button', {name: 'ask'}).click()

    const answer = page.getByText(ANSWER, {exact: true})
    const latest = page.getByRole('button', {name: 'Scroll to bottom', includeHidden: true})
    await expect.element(answer).toBeVisible()
    await expect.element(answer).toBeInViewport()
    await expect.element(latest).toBeDisabled()

    const openTrace = page.getByRole('button', {name: /Hide trace$/})
    await expect.element(openTrace).toBeVisible()
    await openTrace.click()

    await expect.element(page.getByRole('button', {name: /Show trace$/})).toBeVisible()
    await expect.element(answer).toBeInViewport()
    await expect.element(latest).toBeDisabled()
  })
})
