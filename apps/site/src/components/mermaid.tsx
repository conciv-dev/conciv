import {useId, useSyncExternalStore} from 'react'
import {CodeBlock, Pre} from 'fumadocs-ui/components/codeblock'
import {render, type RenderResult} from 'pele'

const FRAME = 'not-prose my-6 overflow-x-auto [&_svg]:mx-auto [&_svg]:block xl:docs-breakout'

function subscribeToFonts(onChange: () => void) {
  document.fonts.addEventListener('loadingdone', onChange)
  return () => document.fonts.removeEventListener('loadingdone', onChange)
}

function readLoadedFont(variable: string) {
  const family = getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
  return family && document.fonts.check(`1em ${family}`) ? family : undefined
}

function readServerFont() {
  return undefined
}

export function Mermaid({chart}: {chart: string}) {
  const id = useId()
  const fontFamily = useSyncExternalStore(subscribeToFonts, () => readLoadedFont('--font-sans'), readServerFont)
  const fontFamilyMono = useSyncExternalStore(subscribeToFonts, () => readLoadedFont('--font-mono'), readServerFont)
  const options = {fontFamily, fontFamilyMono, linkRel: 'noopener nofollow'}

  let wide: RenderResult
  let narrow: RenderResult
  try {
    wide = render(chart, {...options, idPrefix: id})
    narrow = render(chart, {...options, idPrefix: `${id}narrow`, maxWidth: 320})
  } catch {
    return (
      <CodeBlock title="Mermaid">
        <Pre>
          <code>
            {chart.split('\n').flatMap((line, index) => [
              index === 0 ? '' : '\n',
              <span key={`${index}:${line}`} className="line">
                {line}
              </span>,
            ])}
          </code>
        </Pre>
      </CodeBlock>
    )
  }

  if (narrow.width >= wide.width) return <div className={FRAME} dangerouslySetInnerHTML={{__html: wide.svg}} />

  return (
    <div className={`@container ${FRAME}`}>
      <div className="@max-xl:hidden" dangerouslySetInnerHTML={{__html: wide.svg}} />
      <div className="@xl:hidden" dangerouslySetInnerHTML={{__html: narrow.svg}} />
    </div>
  )
}
