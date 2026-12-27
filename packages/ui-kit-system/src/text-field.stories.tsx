import {createSignal, Show} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {createStore} from 'solid-js/store'
import X from 'lucide-solid/icons/x'
import {Button} from './button.js'
import {ClipboardCopyButton} from './clipboard-copy-button.js'
import {FieldShell} from './field-shell.js'
import {TextArea, TextField} from './text-field.js'

const meta: Meta = {title: 'ui-kit-system/TextField'}
export default meta
type Story = StoryObj

const WRAPPING_TEXT =
  'the quick brown fox jumps over the lazy dog and keeps running far beyond the edge of the visible composer area'

export const RefitsWhenWidthShrinks: Story = {
  render: () => {
    const [width, setWidth] = createSignal(600)
    return (
      <div>
        <button type="button" onClick={() => setWidth(240)}>
          narrow
        </button>
        <div style={{width: `${width()}px`}}>
          <TextArea placeholder="Ask anything…" minRows={1} maxRows={12} value={WRAPPING_TEXT} />
        </div>
      </div>
    )
  },
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const area = c.getByPlaceholderText('Ask anything…')
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- whether the box grew to fit its text, rather than scrolling it, is the box model itself; no role or state reports it
    await waitFor(() => expect(area.scrollHeight).toBeLessThanOrEqual(area.clientHeight))

    await userEvent.click(c.getByText('narrow'))

    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the box still fits its text after the column narrows, which only the box model reports
    await waitFor(() => expect(area.scrollHeight).toBeLessThanOrEqual(area.clientHeight))
  },
}

export const FitsWhenThePageTransitionsTextareas: Story = {
  render: () => (
    <div style={{width: '600px'}}>
      <style>{'textarea { transition: padding 60s linear !important }'}</style>
      <TextArea placeholder="Plain note" unstyled minRows={1} maxRows={12} value={WRAPPING_TEXT} />
      <TextArea placeholder="Padded note" unstyled class="p-4" minRows={1} maxRows={12} value={WRAPPING_TEXT} />
    </div>
  ),
  play: async ({canvasElement}) => {
    const padded = within(canvasElement).getByPlaceholderText('Padded note')
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- as above: a padded textarea that fits its content shows no scrollbar, and only the box says so
    await waitFor(() => expect(padded.scrollHeight).toBeLessThanOrEqual(padded.clientHeight))
  },
}

export const Autosize: Story = {
  render: () => {
    const [value, setValue] = createSignal('')
    return (
      <TextArea
        placeholder="Ask anything…"
        minRows={1}
        maxRows={5}
        value={value()}
        onInput={(event) => setValue(event.currentTarget.value)}
      />
    )
  },
  play: async ({canvasElement}) => {
    const c = within(canvasElement)
    const area = c.getByPlaceholderText('Ask anything…')
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- autosize is a growth, so the before is half of a relation and not a number anyone chose
    const before = area.clientHeight
    await userEvent.type(area, 'line one\nline two\nline three')
    // oxlint-disable-next-line conciv/no-geometry-in-tests -- the other half: the box grew after typing, compared with itself rather than with a token
    await waitFor(() => expect(area.clientHeight).toBeGreaterThan(before))
  },
}

const STACK = 'flex flex-col gap-4 w-md max-w-full'
const COUNTER = 'self-end font-mono text-[0.6875rem] color-faint tabular-nums'
const NOTE_LIMIT = 80
const COUNT_FORMAT = new Intl.NumberFormat()

function TextStates() {
  const [state, setState] = createStore({
    name: 'Ada Lovelace',
    website: 'example.com',
    username: 'ada lovelace',
    bio: '',
  })
  const nameError = () => (state.name.trim() === '' ? 'Enter your name.' : undefined)
  const usernameError = () =>
    /^[a-z0-9_]+$/.test(state.username) ? undefined : 'Use lowercase letters, digits and underscores.'
  const bioError = () => (state.bio.length > NOTE_LIMIT ? `Keep it under ${NOTE_LIMIT} characters.` : undefined)
  return (
    <div class={STACK}>
      <FieldShell label="Full name" description="Shown on your profile." error={nameError()}>
        <TextField value={state.name} onInput={(event) => setState('name', event.currentTarget.value)} />
      </FieldShell>
      <FieldShell label="Website">
        <TextField
          value={state.website}
          addonStart="https://"
          mono
          action={<ClipboardCopyButton text={`https://${state.website}`} tooltips={{idle: 'Copy link'}} size="icon" />}
          onInput={(event) => setState('website', event.currentTarget.value)}
        />
      </FieldShell>
      <FieldShell label="Username" error={usernameError()}>
        <TextField value={state.username} mono onInput={(event) => setState('username', event.currentTarget.value)} />
      </FieldShell>
      <FieldShell label="Account id" readOnly>
        <TextField value="acct_8f2c" addonEnd=".id" mono />
      </FieldShell>
      <FieldShell label="Company" description="Join an organization first." disabled>
        <TextField value="" placeholder="Not set" />
      </FieldShell>
      <FieldShell label="Bio" description="A few words about you." error={bioError()}>
        <TextArea
          value={state.bio}
          placeholder="Write something short."
          minRows={3}
          maxRows={10}
          onInput={(event) => setState('bio', event.currentTarget.value)}
        />
        <Show when={state.bio.length > 0}>
          <span class={COUNTER} classList={{'color-error': state.bio.length > NOTE_LIMIT}}>
            {`${COUNT_FORMAT.format(state.bio.length)} / ${COUNT_FORMAT.format(NOTE_LIMIT)}`}
          </span>
        </Show>
      </FieldShell>
    </div>
  )
}

export const States: Story = {render: () => <TextStates />}

export const Sizes: Story = {
  render: () => (
    <div class={STACK}>
      <FieldShell label="Medium">
        <TextField placeholder="Search plugins" />
      </FieldShell>
      <FieldShell label="Large">
        <TextField size="lg" placeholder="Search plugins" />
      </FieldShell>
      <FieldShell label="Large with addons">
        <TextField
          size="lg"
          value="example.com"
          addonStart="https://"
          addonEnd="/"
          mono
          action={<ClipboardCopyButton text="https://example.com/" tooltips={{idle: 'Copy link'}} size="icon" />}
        />
      </FieldShell>
      <div class="flex gap-2 items-center">
        <TextField placeholder="Medium beside a medium button" aria-label="Medium beside a button" class="flex-1" />
        <Button>Save</Button>
        <Button variant="outline" size="icon" aria-label="Clear medium">
          <X aria-hidden="true" />
        </Button>
      </div>
      <div class="flex gap-2 items-center">
        <TextField
          size="lg"
          placeholder="Large beside a large button"
          aria-label="Large beside a button"
          class="flex-1"
        />
        <Button size="lg">Save</Button>
        <Button variant="outline" size="icon-lg" aria-label="Clear large">
          <X aria-hidden="true" />
        </Button>
      </div>
    </div>
  ),
}

export const Keyboard: Story = {
  render: () => <TextStates />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const name = canvas.getByRole('textbox', {name: 'Full name'})
    await expect(name).toHaveAccessibleDescription('Shown on your profile.')
    const username = canvas.getByRole('textbox', {name: 'Username'})
    await expect(username).toHaveAccessibleDescription(/Use lowercase letters, digits and underscores\./)
    await expect(username).toHaveAttribute('aria-invalid', 'true')

    await userEvent.click(name)
    await userEvent.clear(name)
    await expect(canvas.getByText('Enter your name.')).toBeVisible()
    await expect(name).toHaveAttribute('aria-invalid', 'true')
    await userEvent.type(name, 'Grace')
    await waitFor(() => expect(name).not.toHaveAttribute('aria-invalid', 'true'))
    await expect(name).toHaveValue('Grace')

    await userEvent.tab()
    const website = canvas.getByRole('textbox', {name: 'Website'})
    await expect(website).toHaveFocus()
    await userEvent.tab()
    await expect(canvas.getByRole('button', {name: 'Copy link'})).toHaveFocus()
    await userEvent.tab()
    await expect(username).toHaveFocus()
    await userEvent.clear(username)
    await userEvent.type(username, 'grace_h')
    await waitFor(() => expect(username).not.toHaveAttribute('aria-invalid', 'true'))

    await expect(canvas.getByRole('textbox', {name: 'Account id'})).toHaveAttribute('readonly')
    await expect(canvas.getByRole('textbox', {name: 'Company'})).toBeDisabled()

    const bio = canvas.getByRole('textbox', {name: 'Bio'})
    await userEvent.type(
      bio,
      'Writes compilers, teaches maths, and walks the dog twice a day without fail, rain or shine.',
    )
    await expect(canvas.getByText('91 / 80')).toBeVisible()
    await expect(canvas.getByText('Keep it under 80 characters.')).toBeVisible()
    await expect(bio).toHaveAttribute('aria-invalid', 'true')
  },
}
