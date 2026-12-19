import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {AgentRegistryProvider, createAgent, createRegistry} from '@conciv/ui-kit-system/agent'
import {RichTextField} from '../../src/index.js'

describe('an agent reads a rich text field', () => {
  test('the agent writes in an editable field, and a disabled field reads as disabled with nothing to do', async () => {
    const registry = createRegistry()
    const {agent} = createAgent({registry})
    render(() => (
      <AgentRegistryProvider registry={registry}>
        <RichTextField label="Note" value="" onValueChange={() => undefined} />
        <RichTextField label="Locked note" value="" onValueChange={() => undefined} disabled />
      </AgentRegistryProvider>
    ))
    await expect.element(page.getByRole('textbox', {name: 'Locked note'})).toBeVisible()
    expect(agent.snapshot()).toEqual([
      expect.objectContaining({component: 'editor', actions: ['setValue', 'clear', 'submit']}),
      expect.objectContaining({component: 'editor', disabled: true, actions: []}),
    ])
    const locked = await agent.act({steps: [{ref: 'c2', action: 'setValue', args: ['Ship it']}]})
    expect(locked.ok).toBe(false)
    const written = await agent.act({steps: [{ref: 'c1', action: 'setValue', args: ['Ship it']}]})
    expect(written.ok).toBe(true)
    await expect.element(page.getByRole('textbox', {name: 'Note'})).toHaveTextContent('Ship it')
    agent.destroy()
  })
})

describe('a rich text field placed in the page after it mounts', () => {
  test('the field leaves no selection listener on the document once it unmounts', async () => {
    const calls: string[] = []
    const {addEventListener, removeEventListener} = Document.prototype
    Document.prototype.addEventListener = function (
      this: Document,
      type: string,
      callback: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ) {
      if (type === 'selectionchange' && this === document) calls.push('add')
      addEventListener.call(this, type, callback, options)
    }
    Document.prototype.removeEventListener = function (
      this: Document,
      type: string,
      callback: EventListenerOrEventListenerObject,
      options?: boolean | EventListenerOptions,
    ) {
      if (type === 'selectionchange' && this === document) calls.push('remove')
      removeEventListener.call(this, type, callback, options)
    }
    const holder = document.createElement('template')
    const stage = holder.content.appendChild(holder.content.ownerDocument.createElement('div'))
    try {
      const {unmount} = render(() => <RichTextField label="Late note" value="" onValueChange={() => undefined} />, {
        container: stage,
      })
      document.body.appendChild(stage)
      await expect.element(page.getByRole('textbox', {name: 'Late note'})).toBeVisible()
      unmount()
      stage.remove()
    } finally {
      Document.prototype.addEventListener = addEventListener
      Document.prototype.removeEventListener = removeEventListener
    }
    expect(calls.filter((call) => call === 'add').length).toBe(calls.filter((call) => call === 'remove').length)
  })
})
