import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {render, screen} from '@solidjs/testing-library'
import {createStore} from 'solid-js/store'
import {Markdown} from '../../src/ui-kit-chat.js'

describe('a mermaid diagram in a reply', () => {
  test('draws on a page that declares no diagram font', async () => {
    render(() => <Markdown content={'```mermaid\ngraph TD\n  A[Start] --> B[Done]\n```'} />)

    expect(await screen.findByRole('graphics-document')).toBeVisible()
  })
})

describe('a code block in a streaming reply', () => {
  function codeLine(index: number): string {
    return `const step${String(index).padStart(2, '0')} = ${index}`
  }

  function streamedFence(lines: number, streaming: boolean): string {
    const code = Array.from({length: lines}, (_, index) => codeLine(index + 1)).join('\n')
    return streaming ? `Here is the code.\n\n\`\`\`ts\n${code}` : `Here is the code.\n\n\`\`\`ts\n${code}\n\`\`\`\n`
  }

  test('follows the newest line until the reader scrolls up, follows again from the end, and stays put when the reply ends', async () => {
    const [reply, setReply] = createStore({lines: 30, streaming: true})
    render(() => <Markdown content={streamedFence(reply.lines, reply.streaming)} streaming={reply.streaming} />)
    const code = page.getByRole('group', {name: 'ts code'})
    const firstLine = code.getByText(codeLine(1))

    await expect.element(code.getByText(codeLine(30))).toBeInViewport()
    await expect.element(firstLine).not.toBeInViewport()

    await userEvent.click(code)
    await userEvent.keyboard('{Home}')
    await expect.element(firstLine).toBeInViewport()

    setReply('lines', 35)
    await expect.element(code.getByText(codeLine(35))).toBeInTheDocument()
    await expect.element(firstLine).toBeInViewport()
    await expect.element(code.getByText(codeLine(35))).not.toBeInViewport()

    await userEvent.keyboard('{End}')
    await expect.element(code.getByText(codeLine(35))).toBeInViewport()
    setReply('lines', 40)
    await expect.element(code.getByText(codeLine(40))).toBeInViewport()

    setReply('streaming', false)
    await expect.element(code.getByText(codeLine(40))).toBeInViewport()
    await expect.element(firstLine).not.toBeInViewport()
  })
})
