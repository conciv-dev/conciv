import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, within, userEvent, waitFor} from 'storybook/test'
import {createStore} from 'solid-js/store'
import {FieldShell} from './field-shell.js'
import {TagsInput} from './tags-input.js'

const meta: Meta = {title: 'ui-kit-system/TagsInput'}
export default meta
type Story = StoryObj

const STACK = 'flex flex-col gap-5 w-120 max-w-full'
const NOTE = 'text-[0.75rem] text-chat-text-2'

function TagStates() {
  const [state, setState] = createStore<{topics: string[]; recipients: string[]}>({
    topics: ['design'],
    recipients: ['ana@example.com', 'bo@example.com', 'cy@example.com'],
  })
  const recipientsError = () => (state.recipients.length > 2 ? 'At most 2 recipients.' : undefined)
  return (
    <div class={STACK}>
      <FieldShell label="Topics" description="Press Enter or comma to add one.">
        <TagsInput
          value={state.topics}
          placeholder="Add a topic"
          onValueChange={(value) => setState('topics', value)}
        />
      </FieldShell>
      <FieldShell label="Recipients" error={recipientsError()}>
        <TagsInput value={state.recipients} onValueChange={(value) => setState('recipients', value)} />
      </FieldShell>
      <FieldShell label="Categories" readOnly>
        <TagsInput value={['books', 'music']} />
      </FieldShell>
      <FieldShell label="Keywords" description="Publish the page first." disabled>
        <TagsInput value={['draft']} />
      </FieldShell>
      <p class={NOTE}>Topics {state.topics.join(', ')}</p>
    </div>
  )
}

export const States: Story = {render: () => <TagStates />}

export const Keyboard: Story = {
  render: () => <TagStates />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const topics = canvas.getByRole('textbox', {name: 'Topics'})
    await expect(topics).toHaveAccessibleDescription('Press Enter or comma to add one.')
    await expect(canvas.getByRole('textbox', {name: 'Recipients'})).toHaveAccessibleDescription(
      /At most 2 recipients\./,
    )

    await userEvent.click(topics)
    await userEvent.type(topics, 'travel{Enter}')
    await expect(canvas.getByText('travel')).toBeVisible()
    await expect(canvas.getByText('Topics design, travel')).toBeVisible()
    await userEvent.type(topics, 'food,')
    await expect(canvas.getByText('Topics design, travel, food')).toBeVisible()
    await expect(topics).toHaveFocus()

    await userEvent.keyboard('{Backspace}')
    await userEvent.keyboard('{Backspace}')
    await waitFor(() => expect(canvas.queryByText('food')).toBeNull())
    await expect(canvas.getByText('Topics design, travel')).toBeVisible()

    await userEvent.click(canvas.getByRole('button', {name: 'Remove cy@example.com'}))
    await waitFor(() => expect(canvas.queryByText('cy@example.com')).toBeNull())
    await expect(canvas.queryByText('At most 2 recipients.')).toBeNull()

    await expect(canvas.queryByRole('button', {name: 'Remove books'})).toBeNull()
    await expect(canvas.getByRole('textbox', {name: 'Categories'})).toBeDisabled()
    await expect(canvas.getByRole('textbox', {name: 'Keywords'})).toBeDisabled()
  },
}

const KEYS = ['level', 'service', 'plugin']
const VALUES = [
  {key: 'plugin', value: '"test-runner"', count: 31},
  {key: 'plugin', value: '"tanstack"', count: 12},
]

function suggestTerms(text: string) {
  const term = /^(?<key>\w+) == (?<partial>"[^"]*)$/.exec(text)?.groups
  if (term) {
    return VALUES.filter((entry) => entry.key === term.key && entry.value.startsWith(term.partial ?? '')).map(
      (entry) => ({value: `${entry.key} == ${entry.value}`, label: entry.value, meta: String(entry.count)}),
    )
  }
  if (!/^\w+$/.test(text)) return []
  return KEYS.filter((key) => key.startsWith(text)).map((key) => ({value: `${key} == "`, label: key}))
}

function readSuggestionsNote(text: string): string {
  const key = /^(?<key>\w+) == "/.exec(text)?.groups?.key
  if (key === undefined) return 'Keys in range'
  return `Values of ${key} in range`
}

function CelSearch() {
  const [state, setState] = createStore<{terms: string[]; text: string}>({terms: [], text: ''})
  return (
    <div class={STACK}>
      <FieldShell label="Search" description="One CEL term per chip. Press Enter to add it.">
        <TagsInput
          value={state.terms}
          onValueChange={(terms) => setState('terms', terms)}
          inputValue={state.text}
          onInputValueChange={(text) => setState('text', text)}
          delimiter={null}
          suggestions={suggestTerms(state.text)}
          suggestionsNote={readSuggestionsNote(state.text)}
          suggestionsEmpty="No matches in this range"
          onSuggestionSelect={(text) => setState('text', text)}
          placeholder='level == "error"'
        />
      </FieldShell>
      <p class={NOTE}>Where {state.terms.join(' && ')}</p>
    </div>
  )
}

export const Cel: Story = {
  render: () => <CelSearch />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const page = within(canvasElement.ownerDocument.body)
    const search = canvas.getByRole('combobox', {name: 'Search'})

    await userEvent.click(search)
    await userEvent.type(search, 'level in [["error", "warn"]{Enter}')
    await expect(canvas.getByText('level in ["error", "warn"]')).toBeVisible()
    await expect(canvas.getByText('Where level in ["error", "warn"]')).toBeVisible()
    await expect(search).toHaveValue('')

    await userEvent.type(search, 'plu')
    await userEvent.click(await page.findByRole('option', {name: 'plugin'}))
    await waitFor(() => expect(search).toHaveValue('plugin == "'))
    await userEvent.type(search, 'te')
    const testRunner = await page.findByRole('option', {name: /"test-runner"/})
    await waitFor(() => expect(testRunner).toBeVisible())
    await expect(page.getByText('Values of plugin in range')).toBeVisible()
    await expect(page.queryByRole('option', {name: /"tanstack"/})).toBeNull()
    await userEvent.type(search, 'x')
    const noMatches = await page.findByText('No matches in this range')
    await waitFor(() => expect(noMatches).toBeVisible())
    await userEvent.keyboard('{Backspace}')
    const testRunnerAgain = await page.findByRole('option', {name: /"test-runner"/})
    await waitFor(() => expect(testRunnerAgain).toBeVisible())
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(search).toHaveValue('plugin == "test-runner"'))
    await userEvent.keyboard('{Enter}')
    await expect(canvas.getByText('Where level in ["error", "warn"] && plugin == "test-runner"')).toBeVisible()
    await expect(search).toHaveFocus()

    await userEvent.type(search, 'level == "fatal"')
    await expect(await page.findByRole('listbox')).toHaveTextContent('No matches in this range')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('listbox')).toBeNull())
    await expect(search).toHaveValue('level == "fatal"')
    await userEvent.keyboard('{Enter}')
    await expect(
      canvas.getByText('Where level in ["error", "warn"] && plugin == "test-runner" && level == "fatal"'),
    ).toBeVisible()
    await expect(search).toHaveValue('')
  },
}

export const LoadingSuggestions: Story = {
  render: () => (
    <div class={STACK}>
      <FieldShell label="Search">
        <TagsInput value={[]} suggestions={[]} suggestionsLoading suggestionsEmpty="No matches in this range" />
      </FieldShell>
    </div>
  ),
  play: async ({canvasElement}) => {
    const page = within(canvasElement.ownerDocument.body)
    await userEvent.type(within(canvasElement).getByRole('combobox', {name: 'Search'}), 'le')
    await expect(await page.findByRole('progressbar', {name: 'Loading suggestions'})).toBeVisible()
    await expect(page.queryByText('No matches in this range')).toBeNull()
  },
}
