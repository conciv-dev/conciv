import {render} from '@solidjs/testing-library'
import {createSignal, For} from 'solid-js'
import {describe, expect, test} from 'vitest'
import {page, userEvent} from 'vitest/browser'
import {CodeBlock, CodeBlockViewport} from '../../src/tools/styled/code-block.js'
import '../fixtures/code-block-viewport.css'

describe('a reader takes the scroller of a live code block', () => {
  function codeLine(index: number): string {
    return `const step${String(index).padStart(2, '0')} = ${index}`
  }

  test('it follows the newest line on its own, and a reader who touches the scroller without moving it keeps their place when the next lines arrive', async () => {
    const [lineCount, setLineCount] = createSignal(30)
    const lines = () => Array.from({length: lineCount()}, (_, offset) => codeLine(offset + 1))
    render(() => (
      <CodeBlock label="steps.ts" text={lines().join('\n')}>
        <CodeBlockViewport live>
          <For each={lines()}>{(line) => <div>{line}</div>}</For>
        </CodeBlockViewport>
      </CodeBlock>
    ))
    const code = page.getByRole('group', {name: 'steps.ts code'})
    await expect.element(code.getByText(codeLine(30))).toBeInViewport()
    await expect.element(code.getByText(codeLine(1))).not.toBeInViewport()

    await userEvent.click(code.getByText(codeLine(25)))
    setLineCount(40)

    await expect.element(code.getByText(codeLine(40))).toBeInTheDocument()
    await expect.element(code.getByText(codeLine(30))).toBeInViewport()
    await expect.element(code.getByText(codeLine(40))).not.toBeInViewport()
  })

  test('a reader at the newest line who presses for the end keeps following it, and a key that takes them away leaves them where it put them', async () => {
    const [lineCount, setLineCount] = createSignal(30)
    const lines = () => Array.from({length: lineCount()}, (_, offset) => codeLine(offset + 1))
    render(() => (
      <CodeBlock label="steps.ts" text={lines().join('\n')}>
        <CodeBlockViewport live>
          <For each={lines()}>{(line) => <div>{line}</div>}</For>
        </CodeBlockViewport>
      </CodeBlock>
    ))
    const code = page.getByRole('group', {name: 'steps.ts code'})
    await expect.element(code.getByText(codeLine(30))).toBeInViewport()

    await userEvent.tab()
    await expect.element(code).toHaveFocus()
    await userEvent.keyboard('{End}')
    setLineCount(40)

    await expect.element(code.getByText(codeLine(40))).toBeInViewport()

    await userEvent.keyboard('{Home}')
    await expect.element(code.getByText(codeLine(1))).toBeInViewport()
    setLineCount(50)

    await expect.element(code.getByText(codeLine(50))).toBeInTheDocument()
    await expect.element(code.getByText(codeLine(1))).toBeInViewport()
    await expect.element(code.getByText(codeLine(50))).not.toBeInViewport()
  })

  test('a reader who let the newest line go by clicking it asks for it again with a key, and keeps it until a key pages them away', async () => {
    const [lineCount, setLineCount] = createSignal(30)
    const lines = () => Array.from({length: lineCount()}, (_, offset) => codeLine(offset + 1))
    render(() => (
      <CodeBlock label="steps.ts" text={lines().join('\n')}>
        <CodeBlockViewport live>
          <For each={lines()}>{(line) => <div>{line}</div>}</For>
        </CodeBlockViewport>
      </CodeBlock>
    ))
    const code = page.getByRole('group', {name: 'steps.ts code'})
    await expect.element(code.getByText(codeLine(30))).toBeInViewport()

    await userEvent.click(code.getByText(codeLine(30)))
    await expect.element(code).toHaveFocus()
    await userEvent.keyboard('{End}')
    setLineCount(40)

    await expect.element(code.getByText(codeLine(40))).toBeInViewport()

    await userEvent.keyboard(' ')
    setLineCount(50)

    await expect.element(code.getByText(codeLine(50))).toBeInViewport()

    await userEvent.keyboard('{Shift>} {/Shift}')
    await expect.element(code.getByText(codeLine(50))).not.toBeInViewport()
    setLineCount(60)

    await expect.element(code.getByText(codeLine(60))).toBeInTheDocument()
    await expect.element(code.getByText(codeLine(60))).not.toBeInViewport()
  })
})
