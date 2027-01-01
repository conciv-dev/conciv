import {Menu} from '../../src/menu.js'
import {createStore} from 'solid-js/store'
import {Tooltip} from '../../src/tooltip.js'
import {Popover} from '../../src/popover.js'
import {describe, expect, test} from 'vitest'
import {Combobox} from '../../src/combobox.js'
import {page, userEvent} from 'vitest/browser'
import {type ComponentProps, Show} from 'solid-js'
import {render, screen} from '@solidjs/testing-library'
import {createListCollection} from '../../src/select.js'
import {FloatingPanel} from '../../src/floating-panel.js'
import {EnvironmentProvider} from '../../src/environment.js'
import {AnchoredListbox} from '../../src/anchored-listbox.js'
import {createEventListener} from '@solid-primitives/event-listener'
import {LayerStackProvider, useLayerStack} from '../../src/layer-stack.js'

describe('Escape ownership', () => {
  function Filter() {
    let form: HTMLFormElement | undefined
    createEventListener(
      document,
      'keydown',
      (event) => {
        if (event.key === 'Escape') form?.reset()
      },
      {capture: true},
    )
    return (
      <form ref={(element) => (form = element)}>
        <input aria-label="Filter" />
      </form>
    )
  }

  function Actions(props: ComponentProps<typeof Menu.Root>) {
    return (
      <Menu.Root {...props}>
        <Menu.Trigger>Actions</Menu.Trigger>
        <Menu.Context>
          {(menu) => (
            <Show when={menu().open}>
              <Menu.Positioner>
                <Menu.Content>
                  <Menu.Item value="copy">Copy</Menu.Item>
                  {props.children}
                </Menu.Content>
              </Menu.Positioner>
            </Show>
          )}
        </Menu.Context>
      </Menu.Root>
    )
  }

  const filter = () => page.getByRole('textbox', {name: 'Filter'})
  const actions = () => page.getByRole('button', {name: 'Actions'})
  const copy = () => page.getByRole('menuitem', {name: 'Copy'})

  async function openActions() {
    await userEvent.click(actions())
    await expect.element(copy()).toBeVisible()
  }

  async function dismissActions() {
    await userEvent.keyboard('{Escape}')
    await expect.element(copy()).not.toBeInTheDocument()
  }

  test('Escape follows opening order across providers, siblings and nested menus, then skips unmounted layers', async () => {
    const first = render(() => (
      <EnvironmentProvider>
        <Filter />
        <Popover.Root closeOnInteractOutside={false}>
          <Popover.Trigger>Details</Popover.Trigger>
          <Popover.Positioner>
            <Popover.Content aria-label="Details">File information</Popover.Content>
          </Popover.Positioner>
        </Popover.Root>
        <Popover.Root unmountOnExit closeOnInteractOutside={false}>
          <Popover.Trigger>Tools</Popover.Trigger>
          <Popover.Positioner>
            <Popover.Content aria-label="Tools">
              <Popover.Context>
                {(tools) => <Actions closeOnSelect={false} onSelect={() => tools().setOpen(false)} />}
              </Popover.Context>
            </Popover.Content>
          </Popover.Positioner>
        </Popover.Root>
      </EnvironmentProvider>
    ))
    render(() => (
      <EnvironmentProvider>
        <Popover.Root closeOnInteractOutside={false}>
          <Popover.Trigger>History</Popover.Trigger>
          <Popover.Positioner>
            <Popover.Content aria-label="History">Recent files</Popover.Content>
          </Popover.Positioner>
        </Popover.Root>
      </EnvironmentProvider>
    ))
    const history = page.getByRole('dialog', {name: 'History'})
    async function dismissHistory() {
      await userEvent.click(page.getByRole('button', {name: 'History'}))
      await expect.element(history).toBeVisible()
      await userEvent.keyboard('{Escape}')
      await expect.element(history).not.toBeInTheDocument()
    }
    await userEvent.type(filter(), 'draft')
    await userEvent.click(page.getByRole('button', {name: 'Tools'}))
    const tools = page.getByRole('dialog', {name: 'Tools'})
    const details = page.getByRole('dialog', {name: 'Details'})
    await expect.element(tools).toBeVisible()
    await userEvent.click(page.getByRole('button', {name: 'Details'}))
    await expect.element(details).toBeVisible()
    await expect.element(tools).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(details).not.toBeInTheDocument()
    await expect.element(tools).toBeVisible()
    await dismissHistory()
    await expect.element(tools).toBeVisible()
    for (let cycle = 0; cycle < 2; cycle++) {
      await openActions()
      await dismissActions()
      await expect.element(tools).toBeVisible()
    }
    await openActions()
    await userEvent.click(copy())
    await expect.element(tools).not.toBeInTheDocument()
    await expect.element(actions()).not.toBeInTheDocument()
    await expect.element(copy()).not.toBeInTheDocument()
    await expect.element(filter()).toHaveValue('draft')
    await userEvent.keyboard('{Escape}')
    await expect.element(filter()).toHaveValue('')
    first.unmount()
    await dismissHistory()
  })

  test('Escape cancels a resize before closing a menu opened during the drag', async () => {
    render(() => (
      <LayerStackProvider>
        <FloatingPanel.Root defaultOpen>
          <FloatingPanel.ResizeTrigger axis="e" role="separator" aria-label="Resize panel">
            Resize
          </FloatingPanel.ResizeTrigger>
          <FloatingPanel.Context>
            {(panel) => (
              <Show when={panel().resizing}>
                <span>Resizing</span>
              </Show>
            )}
          </FloatingPanel.Context>
        </FloatingPanel.Root>
        <Actions />
      </LayerStackProvider>
    ))
    const handle = page.getByRole('separator', {name: 'Resize panel'})
    await userEvent.pointer([{target: handle, keys: '[MouseLeft>]'}])
    await expect.element(page.getByText('Resizing')).toBeVisible()
    screen.getByRole('button', {name: 'Actions'}).click()
    await expect.element(copy()).toBeVisible()
    await expect.element(page.getByText('Resizing')).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(page.getByText('Resizing')).not.toBeInTheDocument()
    await expect.element(copy()).toBeVisible()
    await dismissActions()
    await userEvent.pointer([{keys: '[/MouseLeft]'}])
  })

  test('Escape cancels a menu search, returns from a submenu, dismisses the menu and clears the filter', async () => {
    let search: HTMLInputElement | undefined
    render(() => (
      <LayerStackProvider>
        <Filter />
        <input aria-label="Find action" ref={(element) => (search = element)} />
        <Actions
          onEscapeKeyDown={(event) => {
            if (!search?.value) return
            event.preventDefault()
            search.value = ''
          }}
          onOpenChange={({open}, change) => {
            if (open) return
            const {reason, source, event} = change
            if (
              reason !== 'escape-key' ||
              source !== 'keyboard' ||
              !(event instanceof KeyboardEvent) ||
              event.type !== 'keydown' ||
              event.key !== 'Escape'
            )
              change.cancel()
          }}
        >
          <Menu.Root unmountOnExit>
            <Menu.TriggerItem>Export</Menu.TriggerItem>
            <Menu.Positioner>
              <Menu.Content aria-label="Export">
                <Menu.Item value="pdf">PDF</Menu.Item>
              </Menu.Content>
            </Menu.Positioner>
          </Menu.Root>
        </Actions>
      </LayerStackProvider>
    ))
    await userEvent.type(filter(), 'draft')
    const find = page.getByRole('textbox', {name: 'Find action'})
    await userEvent.type(find, 'copy')
    await openActions()
    await userEvent.keyboard('{Escape}')
    await expect.element(find).toHaveValue('')
    await expect.element(copy()).toBeVisible()
    await expect.element(filter()).toHaveValue('draft')
    const parent = page.getByRole('menu', {name: 'Actions'})
    await expect.element(parent).toHaveFocus()
    await userEvent.keyboard('{End}{ArrowRight}')
    const submenu = page.getByRole('menu', {name: 'Export'})
    await expect.element(submenu).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    await expect.element(submenu).not.toBeInTheDocument()
    await expect.element(parent).toHaveFocus()
    await dismissActions()
    await expect.element(filter()).toHaveValue('draft')
    await userEvent.keyboard('{Escape}')
    await expect.element(filter()).toHaveValue('')
  })

  test('Escape dismisses slash commands before clearing the editor', async () => {
    function Editor() {
      const [draft, edit] = createStore({text: '', commands: false})
      return (
        <>
          <input
            aria-label="Editor"
            value={draft.text}
            onInput={(event) => edit({text: event.currentTarget.value, commands: event.currentTarget.value === '/'})}
            onKeyDown={(event) => {
              if (event.key === 'Escape') edit({text: ''})
            }}
          />
          <Show when={draft.commands}>
            <AnchoredListbox.Root
              anchor={{x: 0, y: 0, width: 10, height: 10}}
              collection={createListCollection({items: ['Deploy']})}
              onSelect={(text) => edit({text, commands: false})}
              onDismiss={() => edit({commands: false})}
            >
              <AnchoredListbox.Label>Actions</AnchoredListbox.Label>
              <AnchoredListbox.Content>
                <AnchoredListbox.Item item="Deploy" name="Deploy">
                  Deploy
                </AnchoredListbox.Item>
              </AnchoredListbox.Content>
            </AnchoredListbox.Root>
          </Show>
        </>
      )
    }
    async function dismissCommands() {
      const editor = page.getByRole('textbox', {name: 'Editor'})
      const deploy = page.getByRole('option', {name: 'Deploy'})
      await userEvent.type(editor, '/')
      await expect.element(deploy).toBeVisible()
      await userEvent.keyboard('{Escape}')
      await expect.element(deploy).not.toBeInTheDocument()
      await expect.element(editor).toHaveValue('/')
      await expect.element(editor).toHaveFocus()
      await userEvent.keyboard('{Escape}')
      await expect.element(editor).toHaveValue('')
    }
    const provided = render(() => (
      <EnvironmentProvider>
        <Editor />
      </EnvironmentProvider>
    ))
    await dismissCommands()
    provided.unmount()
    render(() => <Editor />)
    await dismissCommands()
  })

  test('Escape dismisses a hint, clears the filter, then closes the preview before the picker', async () => {
    function Picker() {
      const [preview, setPreview] = createStore({open: false})
      let input: HTMLInputElement | undefined
      return (
        <Combobox.Root
          collection={createListCollection({items: ['Checkout']})}
          openOnClick
          onHighlightChange={({highlightedValue}) => setPreview('open', highlightedValue !== null)}
        >
          <Combobox.Control>
            <Combobox.Input aria-label="Search sessions" ref={(element) => (input = element)} />
          </Combobox.Control>
          <Combobox.Positioner>
            <Combobox.Content>
              <Combobox.Item item="Checkout">Checkout</Combobox.Item>
            </Combobox.Content>
          </Combobox.Positioner>
          <Popover.Root
            open={preview.open}
            onOpenChange={({open}) => setPreview('open', open)}
            positioning={{placement: 'right-start', getAnchorElement: () => input ?? null}}
            autoFocus={false}
            portalled={false}
            lazyMount
            unmountOnExit
          >
            <Popover.Positioner>
              <Popover.Content aria-label="Preview">Checkout details</Popover.Content>
            </Popover.Positioner>
          </Popover.Root>
        </Combobox.Root>
      )
    }

    render(() => (
      <EnvironmentProvider>
        <Filter />
        <Tooltip.Root openDelay={0}>
          <Tooltip.Trigger>Copy</Tooltip.Trigger>
          <Tooltip.Content>Copy text</Tooltip.Content>
        </Tooltip.Root>
        <Picker />
      </EnvironmentProvider>
    ))
    await userEvent.type(filter(), 'draft')
    const button = page.getByRole('button', {name: 'Copy'})
    const tooltip = page.getByRole('tooltip', {name: 'Copy text'})
    await userEvent.hover(button)
    await expect.element(tooltip).toBeVisible()
    await expect.element(button).toHaveAccessibleDescription('Copy text')
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('textbox', {name: 'Filter'})).toHaveValue('draft')
    expect(screen.getByRole('button', {name: 'Copy'})).not.toHaveAccessibleDescription()
    await userEvent.keyboard('{Escape}')
    await expect.element(filter()).toHaveValue('')
    await expect.element(tooltip).not.toBeInTheDocument()

    await userEvent.click(page.getByRole('combobox', {name: 'Search sessions'}))
    const option = page.getByRole('option', {name: 'Checkout'})
    await expect.element(option).toBeVisible()
    await userEvent.keyboard('{ArrowDown}')
    const preview = page.getByRole('dialog', {name: 'Preview'})
    await expect.element(preview).toBeVisible()
    await expect.element(option).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(preview).not.toBeInTheDocument()
    await expect.element(option).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(option).not.toBeInTheDocument()
  })

  test('a menu leaves no entries after fifty dismissals and shares Escape with a standalone menu', async () => {
    let stack: ReturnType<typeof useLayerStack>
    function Toolbar() {
      stack = useLayerStack()
      return <Actions />
    }
    const toolbar = render(() => (
      <LayerStackProvider>
        <Toolbar />
      </LayerStackProvider>
    ))
    for (let cycle = 0; cycle < 50; cycle++) {
      await openActions()
      expect(stack?.state.entries).toHaveLength(1)
      await dismissActions()
      expect(stack?.state.entries).toHaveLength(0)
    }
    expect(stack?.state.issued).toBe(50)
    toolbar.unmount()
    render(() => <Toolbar />)
    expect(stack).toBeUndefined()
    await openActions()
    await dismissActions()
    render(() => (
      <LayerStackProvider>
        <Menu.Root unmountOnExit onInteractOutside={(event) => event.preventDefault()}>
          <Menu.Trigger>Files</Menu.Trigger>
          <Menu.Positioner>
            <Menu.Content>
              <Menu.Item value="save">Save</Menu.Item>
            </Menu.Content>
          </Menu.Positioner>
        </Menu.Root>
      </LayerStackProvider>
    ))
    const save = page.getByRole('menuitem', {name: 'Save'})
    await userEvent.click(page.getByRole('button', {name: 'Files'}))
    await expect.element(save).toBeVisible()
    await openActions()
    await expect.element(save).toBeVisible()
    await dismissActions()
    await expect.element(save).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(save).not.toBeInTheDocument()
  })

  test('a hundred ordinary keys do not consult or change the open stack', async () => {
    let reads = 0
    let dismissals = 0
    let stack: ReturnType<typeof useLayerStack>
    function Editor() {
      stack = useLayerStack()
      stack?.enter(
        () => {
          dismissals++
        },
        {
          ownsEscape: false,
          isOpen: () => {
            reads++
            return true
          },
        },
      )
      return <input aria-label="Editor" />
    }
    render(() => (
      <LayerStackProvider>
        <Editor />
      </LayerStackProvider>
    ))
    const state = stack?.state
    const entry = state?.entries[0]
    expect(state?.entries).toHaveLength(1)
    const keys = 'a'.repeat(100)
    await userEvent.click(page.getByRole('textbox', {name: 'Editor'}))
    const readsBeforeTyping = reads
    await userEvent.keyboard(keys)
    expect(screen.getByRole('textbox', {name: 'Editor'})).toHaveValue(keys)
    expect(reads).toBe(readsBeforeTyping)
    expect(dismissals).toBe(0)
    expect(stack?.state).toBe(state)
    expect(stack?.state.entries[0]).toBe(entry)
    await userEvent.keyboard('{Escape}')
    expect(reads).toBe(readsBeforeTyping + 1)
    expect(dismissals).toBe(1)
  })

  test('Escape clears a popover search before closing the popover', async () => {
    function Search() {
      const [query, edit] = createStore({text: ''})
      return (
        <Popover.Root closeOnEscape={!query.text} onEscapeKeyDown={() => edit('text', '')}>
          <Popover.Trigger>Models</Popover.Trigger>
          <Popover.Positioner>
            <Popover.Content aria-label="Models">
              <input
                aria-label="Search"
                value={query.text}
                onInput={(event) => edit('text', event.currentTarget.value)}
              />
            </Popover.Content>
          </Popover.Positioner>
        </Popover.Root>
      )
    }
    render(() => (
      <LayerStackProvider>
        <Search />
      </LayerStackProvider>
    ))
    await userEvent.click(page.getByRole('button', {name: 'Models'}))
    const search = page.getByRole('textbox', {name: 'Search'})
    const dialog = page.getByRole('dialog', {name: 'Models'})
    await userEvent.type(search, 'opus')
    await expect.element(search).toHaveValue('opus')
    await userEvent.keyboard('{Escape}')
    await expect.element(search).toHaveValue('')
    await expect.element(dialog).toBeVisible()
    await userEvent.keyboard('{Escape}')
    await expect.element(dialog).not.toBeInTheDocument()
  })
})
