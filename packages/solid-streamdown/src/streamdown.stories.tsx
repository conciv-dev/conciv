import {createEffect, createSignal, onCleanup} from 'solid-js'
import type {Meta, StoryObj} from 'storybook-solidjs-vite'
import {expect, userEvent, waitFor, within} from 'storybook/test'
import {Streamdown, type CaretVariant, type FenceView, type HighlightCode} from './streamdown.js'
import {storyErrors} from '@conciv/errors'

const ignoreViewFailure = (): void => undefined

const demoHighlight: HighlightCode = (code, lang) => ({
  type: 'element',
  tagName: 'pre',
  properties: {class: 'sd-demo-code', 'data-lang': lang ?? ''},
  children: [{type: 'element', tagName: 'code', properties: {}, children: [{type: 'text', value: code}]}],
})

const SAMPLE = `# Streaming Markdown

This is **streamdown**, ported to Solid. It renders *incrementally* with a token fade-in.

- block-memoized rendering
- incomplete-markdown handling
- per-token animation

\`\`\`ts
function greet(name: string) {
  return \`hello \${name}\`
}
\`\`\`

> Only the growing last block re-parses per token.

| feature | status |
| --- | --- |
| blocks | done |
| animated | done |
`

const COMPLEX_SAMPLE = `
# Complex Markdown Test

## Lists and Nesting
- Level 1
  - Level 2
    - Level 3 with **bold** and *italic*
- Level 1 again
  1. Ordered item
  2. Another ordered item

## Tables
| Feature | Description | Status |
| :--- | :--- | :---: |
| Animation | Smooth token fade-in | 🟢 |
| Stability | No DOM thrashing | 🟢 |
| Caret | Steady baseline cursor | 🟢 |

## Blockquotes
> This is a blockquote.
> It can span multiple lines.
>> Even nested blockquotes should work.

## Code Blocks
\`\`\`ts
interface User {
  id: string;
  name: string;
}

function logUser(user: User) {
  console.log(\`User: \${user.name} (\${user.id})\`);
}
\`\`\`

## Links and Images
[Google](https://google.com)
![Placeholder](https://via.placeholder.com/150)
`

function StreamingDemo(props: {
  full: string
  animated: boolean
  caret?: CaretVariant
  highlightCode?: HighlightCode
  speed?: number
}): ReturnType<typeof Streamdown> {
  const [shown, setShown] = createSignal('')
  const [done, setDone] = createSignal(false)
  createEffect(() => {
    const full = props.full
    setShown('')
    setDone(false)
    let i = 0
    const step = Math.max(1, Math.round(full.length / 150))
    const id = setInterval(() => {
      i += step
      setShown(full.slice(0, i))
      if (i >= full.length) {
        setShown(full)
        clearInterval(id)
        setDone(true)
      }
    }, props.speed ?? 50)
    onCleanup(() => clearInterval(id))
  })
  return (
    <Streamdown
      onViewFailed={ignoreViewFailure}
      animated={props.animated}
      isAnimating={!done()}
      caret={done() ? false : (props.caret ?? 'block')}
      highlightCode={props.highlightCode}
    >
      {shown()}
    </Streamdown>
  )
}

const meta = {
  title: 'solid-streamdown/Streamdown',
  component: Streamdown,
  args: {children: SAMPLE, animated: true, onViewFailed: ignoreViewFailure},
  parameters: {layout: 'padded'},
} satisfies Meta<typeof Streamdown>

export default meta
type Story = StoryObj<typeof meta>

export const Static: Story = {
  render: (args) => (
    <Streamdown onViewFailed={ignoreViewFailure} animated={false} highlightCode={demoHighlight}>
      {args.children}
    </Streamdown>
  ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByText(/Streaming Markdown/)).toBeInTheDocument()
    await expect(canvas.getByText(/block-memoized rendering/)).toBeInTheDocument()
    await expect(canvasElement.querySelector('table')).toBeTruthy()
    await expect(canvasElement.querySelector('.sd-demo-code')).toBeTruthy()
  },
}

export const Streaming: Story = {
  render: (args) => (
    <StreamingDemo full={args.children} animated={args.animated ?? true} caret="block" highlightCode={demoHighlight} />
  ),
  play: async ({canvasElement}) => {
    await waitFor(() => expect(canvasElement.querySelector('[data-sd-animate]')).toBeTruthy(), {timeout: 15000})
    await waitFor(() => expect(canvasElement.textContent).toContain('Streaming Markdown'), {timeout: 15000})
    await waitFor(() => expect(canvasElement.textContent).toContain('per-token animation'), {timeout: 15000})
  },
}

export const ComplexStreaming: Story = {
  render: (args) => (
    <StreamingDemo
      full={COMPLEX_SAMPLE}
      animated={args.animated ?? true}
      caret="block"
      highlightCode={demoHighlight}
      speed={30}
    />
  ),
}

export const CaretPlacement: Story = {
  render: () => (
    <Streamdown onViewFailed={ignoreViewFailure} isAnimating caret="block" highlightCode={demoHighlight}>
      {'First paragraph, complete.\n\n---\n\nSecond paragraph still streaming'}
    </Streamdown>
  ),
}

const WIDGET_DELTAS = [
  'Another long prose passage, no code.\n\n---\n\nIt occurs to me that what we are doing,',
  ' in the most literal sense, is filling a vessel and watching the level rise, and there',
  ' is something almost contemplative in that. A vessel with no bottom would teach you',
  ' nothing; it is precisely because the capacity is finite that the filling becomes informative. You lear',
  'n the size of a thing by reaching its edges. The same is true of attention, of mem',
  'ory, of a working context: you do not really know its sh',
  'ape until you press against its limits and feel where they are. This test, rep',
  'etitive as it looks, is a way of mapping a boundary, and mapping bo',
  'undaries is one of the oldest and most useful things an engineer can do. You cannot reason well about a system whose limits you have never found',
  '.\n\nThere is a reason that so many durable ideas in software come back to the management',
  ' of scarcity. Memory is scarce, so we cache and evict.',
  ' Attention is scarce, so we summarize and prioritize. Time is scarce, so we parallelize and defer. Even',
  ' trust is scarce, spent a little with every claim and replenished sl',
  'owly by every claim that proves true. The whole discipline can be read as a long',
  ' negotiation with limits that will not move, an endless search',
  ' for arrangements that get the most value from resources that refuse to grow. The eng',
  'ineer who pretends the limits are not there builds systems that work be',
  'autifully in the demo and collapse under load. The one who designs around the limits builds things that endure.\n\nAnd yet sc',
  'arcity is not only a constraint; it is also what gives choices meaning. If',
  ' memory were infinite there would be no reason to decide what matters, because everything could',
  ' be kept with equal weight, and a world where everything is kept is a world where nothing is found. The act',
  ' of choosing what to hold close and what to let fade is the act that turns raw cap',
  'acity into actual intelligence. A library is not made use',
  'ful by owning every book ever printed; it is made useful by its catalogue, its arrang',
  'ement, its decisions about what to put within reach. Curation is the value.',
  ' The same is true of a context window, of a codebase, of a working memory: the disc',
  'ipline of leaving things out is what makes the things left in legible.\n\nThis',
  ' is why the small habits matter so much more than they appear to. Grounding before ac',
  'ting, reading before writing, verifying before declaring, touching only what was asked. None',
  ' makes for a good story. But they compound, the way small de',
  'posits compound, until the difference between the engineer who practices them and the one who does not is not a mat',
  'ter of talent but of accumulated reliability. People trust the careful one not because they are br',
  'illiant but because, over a long series of small moments, they were honest, and rest',
  'rained, and right. Reputation in this work is just the integ',
  'ral of many tiny acts of discipline, summed over time.\n\nSo I add this passage to',
  ' the pile, another increment toward the level you are watching climb, and I remain ready to add',
  ' more. The themes are deep enough to sustain a great deal more circling without true repetition, because the',
  ' questions of limits and trust and attention do not have bottoms either. If it',
  ' is sheer volume you need, I will switch to literal lorem ipsum without compla',
  'int. If the measurement is finished, I will go quiet and clipped and wait for the real work',
  '. And if you simply want to keep watching the meter rise, say the word once more and the',
  ' next passage will follow this one exactly as this one followed the last.',
]

function WidgetReplay(props: {stopAt?: number; speed?: number}): ReturnType<typeof Streamdown> {
  const [text, setText] = createSignal('')
  const [done, setDone] = createSignal(false)
  createEffect(() => {
    const stopAt = props.stopAt ?? WIDGET_DELTAS.length
    let acc = ''
    let i = 0
    const id = setInterval(() => {
      acc += WIDGET_DELTAS[i] ?? ''
      setText(acc)
      i += 1
      if (i >= stopAt) {
        clearInterval(id)
        if (stopAt >= WIDGET_DELTAS.length) setDone(true)
      }
    }, props.speed ?? 120)
    onCleanup(() => clearInterval(id))
  })
  return (
    <Streamdown
      onViewFailed={ignoreViewFailure}
      isAnimating={!done()}
      caret={done() ? false : 'block'}
      highlightCode={demoHighlight}
    >
      {text()}
    </Streamdown>
  )
}

export const WidgetStream: Story = {
  render: () => <WidgetReplay />,
}

export const WidgetStreamFrozen: Story = {
  render: () => (
    <Streamdown onViewFailed={ignoreViewFailure} isAnimating caret="block" highlightCode={demoHighlight}>
      {WIDGET_DELTAS[0] ?? ''}
    </Streamdown>
  ),
}

export const CaretCircle: Story = {
  render: (args) => (
    <StreamingDemo full={args.children} animated={args.animated ?? true} caret="circle" highlightCode={demoHighlight} />
  ),
  play: async ({canvasElement}) => {
    await waitFor(() => expect(canvasElement.textContent).toContain('Streaming Markdown'), {timeout: 15000})
  },
}

export const NoAnimation: Story = {
  render: (args) => <StreamingDemo full={args.children} animated={false} highlightCode={demoHighlight} />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    await waitFor(() => expect(canvas.getByText(/Streaming Markdown/)).toBeInTheDocument(), {timeout: 15000})

    await expect(canvasElement.querySelector('[data-sd-animate]')).toBeNull()
  },
}

export const IncompleteMarkdown: Story = {
  render: () => (
    <div>
      <p>healed (parseIncompleteMarkdown, default):</p>
      <div class="sd-healed">
        <Streamdown onViewFailed={ignoreViewFailure} animated={false}>
          {'streaming **bold text'}
        </Streamdown>
      </div>
      <p>raw (parseIncompleteMarkdown=false):</p>
      <div class="sd-raw">
        <Streamdown onViewFailed={ignoreViewFailure} animated={false} parseIncompleteMarkdown={false}>
          {'streaming **bold text'}
        </Streamdown>
      </div>
    </div>
  ),
  play: async ({canvasElement}) => {
    await waitFor(() => expect(canvasElement.querySelector('.sd-healed strong')).toBeTruthy())
    await expect(canvasElement.querySelector('.sd-healed')?.textContent ?? '').not.toContain('**')

    await expect(canvasElement.querySelector('.sd-raw strong')).toBeFalsy()
    await expect(canvasElement.querySelector('.sd-raw')?.textContent ?? '').toContain('**bold')
  },
}

export const RawHtml: Story = {
  render: () => (
    <Streamdown onViewFailed={ignoreViewFailure} animated={false} allowRawHtml>
      {'Press <kbd>Esc</kbd> to close.<script>alert(1)</script>'}
    </Streamdown>
  ),
  play: async ({canvasElement}) => {
    await waitFor(() => expect(canvasElement.querySelector('kbd')).toBeTruthy())
    await expect(canvasElement.querySelector('kbd')?.textContent).toBe('Esc')
    await expect(canvasElement.querySelector('script')).toBeFalsy()
  },
}

export const LinkSafety: Story = {
  render: () => (
    <Streamdown onViewFailed={ignoreViewFailure} animated={false}>
      {
        '[click me](javascript:alert(1)), [data](data:text/html,hi), [vb](vbscript:msgbox(1)) and [ok](https://example.com)'
      }
    </Streamdown>
  ),
  play: async ({canvasElement}) => {
    const links = Array.from(canvasElement.querySelectorAll('a')).map(
      (a) => new URL(a.getAttribute('href') ?? '', 'https://base.invalid'),
    )
    const safeProtocols = ['https:', 'http:', 'irc:', 'ircs:', 'mailto:', 'xmpp:', 'blob:']
    await expect(links.every((link) => safeProtocols.includes(link.protocol))).toBe(true)
    await expect(links.some((link) => link.origin === 'https://example.com')).toBe(true)
  },
}

const LOCAL_LINKS =
  'Read [the renderer](src/streamdown.tsx:326) and the [README](README.md), then `src/streamdown.tsx` next to `src/missing.ts`. The [Solid docs](https://docs.solidjs.com) stay a web link.'

const existingFiles = new Set(['src/streamdown.tsx', 'README.md'])

function LocalFileLinksDemo(): ReturnType<typeof Streamdown> {
  const [opened, setOpened] = createSignal<string[]>([])
  const open = (path: string) => setOpened((paths) => [...paths, path])
  return (
    <div style={{display: 'grid', gap: '24px'}}>
      <section aria-label="No host props">
        <Streamdown onViewFailed={ignoreViewFailure} class="prose-chat" animated={false}>
          {LOCAL_LINKS}
        </Streamdown>
      </section>
      <section aria-label="openLocalFile only">
        <Streamdown onViewFailed={ignoreViewFailure} class="prose-chat" animated={false} openLocalFile={open}>
          {LOCAL_LINKS}
        </Streamdown>
      </section>
      <section aria-label="Both props">
        <Streamdown
          onViewFailed={ignoreViewFailure}
          class="prose-chat"
          animated={false}
          openLocalFile={open}
          localFileExists={(path) => Promise.resolve(existingFiles.has(path))}
        >
          {LOCAL_LINKS}
        </Streamdown>
      </section>
      <output aria-label="Opened files">{`Opened: ${opened().join(', ')}`}</output>
    </div>
  )
}

export const LocalFileLinks: Story = {
  render: () => <LocalFileLinksDemo />,
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)
    const openOnly = within(canvas.getByRole('region', {name: 'openLocalFile only'}))

    await userEvent.click(openOnly.getByRole('link', {name: 'README'}))

    await expect(canvas.getByRole('status', {name: 'Opened files'})).toHaveTextContent('Opened: README.md')
  },
}

const FALLBACK_FENCES = ['```chart', 'sales by month', '```', '', '```broken', 'a view that throws', '```'].join('\n')

const DecliningChart: FenceView = (props) => (
  <figure aria-label="Chart">
    <figcaption>{`Chart of ${props.code.trim()}`}</figcaption>
    <button type="button" onClick={() => props.fallback()}>
      Show the code
    </button>
  </figure>
)

const ThrowingView: FenceView = () => {
  throw storyErrors.SAMPLE_FAILURE({detail: 'the view failed'})
}

const fallbackViews: HighlightCode = (_, lang) => {
  if (lang === 'chart') return DecliningChart
  if (lang === 'broken') return ThrowingView
  return undefined
}

export const FenceFallback: Story = {
  render: () => (
    <Streamdown onViewFailed={ignoreViewFailure} class="prose-chat" animated={false} highlightCode={fallbackViews}>
      {FALLBACK_FENCES}
    </Streamdown>
  ),
  play: async ({canvasElement}) => {
    const canvas = within(canvasElement)

    await expect(canvas.getByText('a view that throws')).toBeVisible()
    await userEvent.click(canvas.getByRole('button', {name: 'Show the code'}))

    await waitFor(() => expect(canvas.queryByRole('figure', {name: 'Chart'})).toBeNull())
    await expect(canvas.getByText('sales by month')).toBeVisible()
  },
}
