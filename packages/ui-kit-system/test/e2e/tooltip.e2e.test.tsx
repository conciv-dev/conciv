import {render} from '@solidjs/testing-library'
import {Show, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {describe, expect, onTestFinished, test} from 'vitest'
import {cdp, page, userEvent} from 'vitest/browser'
import {EnvironmentProvider, Tooltip, TruncatedText} from '../../src/ui-kit-system.js'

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

  function Tip(props: {name: string; onClick?: () => void; closeDelay?: number}): JSX.Element {
    return (
      <Tooltip.Root closeOnClick={props.onClick === undefined} closeDelay={props.closeDelay}>
        <Tooltip.Trigger onClick={() => props.onClick?.()}>{props.name}</Tooltip.Trigger>
        <Tooltip.Content>{`${props.name} the selection`}</Tooltip.Content>
      </Tooltip.Root>
    )
  }

  test('the person points at Copy and waits for its tooltip, moves on to Paste and it shows at once, and once the warm window is over Cut waits again, and closing a toolbar while one of its tooltips shows leaves the others working, and a mail toolbar open from the start shows its tooltip at its first trigger, follows the pointer to Archive, and closes when Archive is deleted under the pointer, and with lean and fuse on a bar burns under Print while its tooltip waits, then moving on to Save swaps the text at once in the one tooltip, and moving from Rename to a clipped file name glides the one tooltip to its full name, and leaving Undo for the empty toolbar and reaching Redo while the tooltip fades out glides that same tooltip to Redo', async () => {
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

    await userEvent.hover(button('Copy'))
    expect(tooltip.query()).toBeNull()
    await expect.element(tooltip).toHaveTextContent('Copy the selection')

    await userEvent.unhover(button('Copy'))
    await expect.element(tooltip).not.toBeInTheDocument()
    await userEvent.hover(button('Paste'))
    await nextFrame()
    expect(tooltip.element()).toHaveTextContent('Paste the selection')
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

    const [mail, setMail] = createStore({archivable: true})
    render(() => (
      <EnvironmentProvider>
        <div
          role="toolbar"
          aria-label="Mail"
          onKeyDown={(event) => {
            if (event.key === 'Delete') setMail('archivable', false)
          }}
        >
          <Tooltip.Root defaultOpen closeOnClick={false}>
            <Tooltip.Trigger value="report">Report</Tooltip.Trigger>
            <Show when={mail.archivable}>
              <Tooltip.Trigger value="archive">Archive</Tooltip.Trigger>
            </Show>
            <Tooltip.Content>Mail actions</Tooltip.Content>
          </Tooltip.Root>
        </div>
      </EnvironmentProvider>
    ))
    await expect.element(button('Report')).toHaveAccessibleDescription('Mail actions')
    await userEvent.click(button('Report'))
    await userEvent.hover(button('Archive'))
    await expect.element(button('Archive')).toHaveAccessibleDescription('Mail actions')
    await userEvent.keyboard('{Delete}')
    await expect.element(button('Archive')).not.toBeInTheDocument()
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
    const fuse = () => document.querySelector('[data-part="fuse"]')
    await userEvent.hover(button('Print'))
    expect(tooltip.query()).toBeNull()
    expect(fuse()).toBeInTheDocument()
    await expect.element(tooltip).toHaveTextContent('Print the selection')
    expect(fuse()).toBeNull()
    await userEvent.hover(button('Save'))
    expect(tooltip.element()).toHaveTextContent('Save the selection')
    expect(tooltip.all()).toHaveLength(1)
    await expect.element(tooltip).not.toHaveTextContent('Print the selection')
    await expect.element(button('Save')).toHaveAccessibleDescription('Save the selection')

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
          <Tip name="Undo" closeDelay={0} />
          <Tip name="Redo" closeDelay={0} />
        </div>
      </EnvironmentProvider>
    ))
    await userEvent.hover(button('Undo'))
    await expect.element(tooltip).toHaveTextContent('Undo the selection')
    const fadingTooltip = tooltip.element()
    await userEvent.hover(page.getByRole('toolbar', {name: 'History'}))
    await expect.element(button('Undo')).not.toHaveAccessibleDescription()
    await userEvent.hover(button('Redo'))
    await expect.element(button('Redo')).toHaveAccessibleDescription('Redo the selection')
    expect(tooltip.all()).toHaveLength(1)
    expect(tooltip.element()).toBe(fadingTooltip)
    await expect.element(tooltip).not.toHaveTextContent('Undo the selection')
  })
})
