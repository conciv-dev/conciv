import {render} from '@solidjs/testing-library'
import {Show, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {describe, expect, onTestFinished, test} from 'vitest'
import {cdp, page, userEvent} from 'vitest/browser'
import {EnvironmentProvider, Tooltip, TruncatedText} from '../../src/index.js'

describe('the one tooltip waits when cold and not when warm', () => {
  async function preferMotion(value: 'reduce' | 'no-preference'): Promise<void> {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    if (reduced.matches === (value === 'reduce')) return
    const delivered = new Promise((resolve) => reduced.addEventListener('change', resolve, {once: true}))
    await cdp().send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value}]})
    await delivered
  }

  function nextFrame(): Promise<number> {
    return new Promise((resolve) => requestAnimationFrame(resolve))
  }

  async function settle(): Promise<void> {
    await nextFrame()
    await nextFrame()
  }

  function centreX(element: Element): number {
    const {left, width} = element.getBoundingClientRect()
    return left + width / 2
  }

  function Tip(props: {name: string; onClick?: () => void}): JSX.Element {
    return (
      <Tooltip.Root closeOnClick={props.onClick === undefined}>
        <Tooltip.Trigger onClick={() => props.onClick?.()}>{props.name}</Tooltip.Trigger>
        <Tooltip.Content>{`${props.name} the selection`}</Tooltip.Content>
      </Tooltip.Root>
    )
  }

  test('the person points at Copy and waits for its tooltip, moves on to Paste and it shows, and once the warm window is over Cut waits again, and closing a toolbar while one of its tooltips shows leaves the others working, and with lean and fuse on the tooltip still waits at Print, then moving on to Save swaps the text at once in the one tooltip, and moving from Rename to a clipped file name glides the one tooltip to its full name, and leaving Undo for the empty toolbar and reaching Redo while the tooltip fades out shows Redo in the one tooltip, and sweeping the whole View row leaves the one tooltip standing over Panel, the trigger it names, and it is still over Panel after the window is resized', async () => {
    onTestFinished(() => preferMotion('reduce'))
    await preferMotion('no-preference')
    const [toolbar, setToolbar] = createStore({open: true})
    render(() => (
      <EnvironmentProvider>
        <Tip name="Copy" />
        <Tip name="Paste" />
        <Tooltip.Provider warmWindow={1}>
          <Tip name="Cut" />
        </Tooltip.Provider>
        <Show when={toolbar.open}>
          <div role="toolbar" aria-label="Format">
            <Tooltip.Provider>
              <Tip name="Bold" />
              <Tip name="Italic" />
              <Tip name="Close" onClick={() => setToolbar('open', false)} />
            </Tooltip.Provider>
            <Tip name="Underline" />
          </div>
        </Show>
      </EnvironmentProvider>
    ))
    const tooltip = page.getByRole('tooltip')
    const button = (name: string) => page.getByRole('button', {name})
    const offCentreFrom = (name: string) => Math.abs(centreX(tooltip.element()) - centreX(button(name).element()))
    const offCentreSlack = 4
    const narrowerViewport = {width: 1100, height: 800}

    await userEvent.hover(button('Copy'))
    expect(tooltip.query()).toBeNull()
    await expect.element(tooltip).toHaveTextContent('Copy the selection')

    await userEvent.unhover(button('Copy'))
    await expect.element(tooltip).not.toBeInTheDocument()
    await userEvent.hover(button('Paste'))
    await expect.element(tooltip).toHaveTextContent('Paste the selection')
    await userEvent.unhover(button('Paste'))
    await expect.element(tooltip).not.toBeInTheDocument()

    await userEvent.hover(button('Cut'))
    await expect.element(tooltip).toHaveTextContent('Cut the selection')
    await userEvent.unhover(button('Cut'))
    await expect.element(tooltip).not.toBeInTheDocument()
    await nextFrame()
    await userEvent.hover(button('Cut'))
    expect(tooltip.query()).toBeNull()
    await expect.element(tooltip).toHaveTextContent('Cut the selection')
    await userEvent.unhover(button('Cut'))
    await expect.element(tooltip).not.toBeInTheDocument()

    await userEvent.hover(button('Close'))
    await expect.element(tooltip).toHaveTextContent('Close the selection')
    await userEvent.click(button('Close'))
    await expect.element(page.getByRole('toolbar', {name: 'Format'})).not.toBeInTheDocument()
    await expect.element(tooltip).not.toBeInTheDocument()
    await userEvent.hover(button('Copy'))
    await expect.element(tooltip).toHaveTextContent('Copy the selection')
    await userEvent.unhover(button('Copy'))
    await expect.element(tooltip).not.toBeInTheDocument()

    render(() => (
      <EnvironmentProvider>
        <Tooltip.Provider lean={6} fuse>
          <div role="toolbar" aria-label="File">
            <Tip name="Print" />
            <Tip name="Save" />
          </div>
        </Tooltip.Provider>
      </EnvironmentProvider>
    ))
    await userEvent.hover(button('Print'))
    expect(tooltip.query()).toBeNull()
    await expect.element(tooltip).toHaveTextContent('Print the selection')
    await userEvent.hover(button('Save'))
    expect(tooltip.element()).toHaveTextContent('Save the selection')
    expect(tooltip.all()).toHaveLength(1)
    await expect.element(tooltip).not.toHaveTextContent('Print the selection')
    await expect.element(button('Save')).toHaveAccessibleDescription('Save the selection')
    await userEvent.unhover(button('Save'))
    await expect.element(tooltip).not.toBeInTheDocument()

    const fileName = 'quarterly-report-final-reviewed-by-legal-and-finance.pdf'
    render(() => (
      <EnvironmentProvider>
        <style>{'.truncate {min-width: 0; overflow: hidden; white-space: nowrap}'}</style>
        <div role="toolbar" aria-label="Files" style={{display: 'flex', width: '10rem'}}>
          <Tip name="Rename" />
          <TruncatedText text={fileName} />
        </div>
      </EnvironmentProvider>
    ))
    await userEvent.hover(button('Rename'))
    await expect.element(tooltip).toHaveTextContent('Rename the selection')
    await userEvent.hover(page.getByText(fileName))
    expect(tooltip.element()).toHaveTextContent(fileName)
    expect(tooltip.all()).toHaveLength(1)
    await expect.element(tooltip).not.toHaveTextContent('Rename the selection')
    await userEvent.unhover(page.getByText(fileName))
    await expect.element(tooltip).not.toBeInTheDocument()

    render(() => (
      <EnvironmentProvider>
        <div role="toolbar" aria-label="History" style={{display: 'flex', gap: '6rem'}}>
          <Tip name="Undo" />
          <Tip name="Redo" />
        </div>
      </EnvironmentProvider>
    ))
    await userEvent.hover(button('Undo'))
    await expect.element(tooltip).toHaveTextContent('Undo the selection')
    await userEvent.hover(page.getByRole('toolbar', {name: 'History'}))
    await expect.element(button('Undo')).not.toHaveAccessibleDescription()
    await userEvent.hover(button('Redo'))
    await expect.element(button('Redo')).toHaveAccessibleDescription('Redo the selection')
    await expect.element(tooltip).toHaveTextContent('Redo the selection')
    expect(tooltip.all()).toHaveLength(1)
    await expect.element(tooltip).not.toHaveTextContent('Undo the selection')
    await userEvent.unhover(button('Redo'))
    await expect.element(tooltip).not.toBeInTheDocument()

    await preferMotion('reduce')
    render(() => (
      <EnvironmentProvider>
        <div role="toolbar" aria-label="View" style={{display: 'flex', 'justify-content': 'center', gap: '7rem'}}>
          <Tip name="Zoom" />
          <Tip name="Grid" />
          <Tip name="Ruler" />
          <Tip name="Panel" />
        </div>
      </EnvironmentProvider>
    ))
    for (const stop of ['Zoom', 'Grid', 'Ruler', 'Panel']) await userEvent.hover(button(stop))
    await expect.element(tooltip).toHaveTextContent('Panel the selection')
    await settle()
    expect(offCentreFrom('Panel')).toBeLessThan(offCentreSlack)
    await page.viewport(narrowerViewport.width, narrowerViewport.height)
    await settle()
    await expect.element(tooltip).toHaveTextContent('Panel the selection')
    expect(offCentreFrom('Panel')).toBeLessThan(offCentreSlack)
  })
})
