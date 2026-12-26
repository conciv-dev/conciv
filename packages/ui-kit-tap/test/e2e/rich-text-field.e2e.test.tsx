import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {render} from '@solidjs/testing-library'
import {AgentRegistryProvider, createAgent, createRegistry} from '@conciv/ui-kit-system/agent'
import {RichTextField, type RichTextFieldHandle} from '../../src/index.js'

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
  test('the field gets its editor inside a hidden subtree, and again when its host joins a shadow tree with nothing else touching the document', async () => {
    function watchSelectionListeners(documents: Document[]): {held: () => number; restore: () => void} {
      const kept = new Map<Document, Set<EventListenerOrEventListenerObject>>()
      for (const target of documents) {
        const live = new Set<EventListenerOrEventListenerObject>()
        kept.set(target, live)
        target.addEventListener = function (
          this: Document,
          type: string,
          callback: EventListenerOrEventListenerObject,
          options?: boolean | AddEventListenerOptions,
        ) {
          if (type === 'selectionchange') live.add(callback)
          EventTarget.prototype.addEventListener.call(this, type, callback, options)
        }
        target.removeEventListener = function (
          this: Document,
          type: string,
          callback: EventListenerOrEventListenerObject,
          options?: boolean | EventListenerOptions,
        ) {
          if (type === 'selectionchange') live.delete(callback)
          EventTarget.prototype.removeEventListener.call(this, type, callback, options)
        }
      }
      return {
        held: () => [...kept.values()].reduce((total, live) => total + live.size, 0),
        restore: () => {
          for (const target of documents) {
            Reflect.deleteProperty(target, 'addEventListener')
            Reflect.deleteProperty(target, 'removeEventListener')
          }
        },
      }
    }

    const holder = document.createElement('template')
    const inert = holder.content.ownerDocument
    const stage = holder.content.appendChild(inert.createElement('div'))
    stage.style.display = 'none'
    const listeners = watchSelectionListeners([document, inert])
    let handle: RichTextFieldHandle | undefined
    try {
      const {unmount} = render(
        () => (
          <RichTextField
            label="Late note"
            value=""
            onValueChange={() => undefined}
            onReady={(api) => {
              handle = api
            }}
          />
        ),
        {container: stage},
      )
      document.body.appendChild(stage)
      await expect.poll(() => handle !== undefined).toBe(true)
      stage.style.removeProperty('display')
      await expect.element(page.getByRole('textbox', {name: 'Late note'})).toBeVisible()
      unmount()
      stage.remove()
    } finally {
      listeners.restore()
    }
    expect(listeners.held()).toBe(0)

    const shadowHost = document.body.appendChild(document.createElement('div'))
    const shadow = shadowHost.attachShadow({mode: 'open'})
    const container = document.createElement('div')
    render(() => <RichTextField label="Shadow note" value="" onValueChange={() => undefined} />, {container})
    shadow.append(container)
    await expect.element(page.getByRole('textbox', {name: 'Shadow note'})).toBeVisible()
    shadowHost.remove()
  })
})
