import {useId, useSyncExternalStore} from 'react'
import {parse, render} from 'pele'
import {CodeBlock, Pre} from 'fumadocs-ui/components/codeblock'

const FRAME = 'not-prose my-6 overflow-x-auto [&_svg]:mx-auto [&_svg]:block xl:docs-breakout'

type Fonts = {fontFamily: string | undefined; fontFamilyMono: string | undefined}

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

function drawDiagram(chart: string, id: string, fonts: Fonts) {
  try {
    const model = parse(chart)
    const options = {...fonts, linkRel: 'noopener nofollow'}
    return {
      wide: render(model, {...options, idPrefix: `${id}wide`}),
      narrow: render(model, {...options, idPrefix: `${id}narrow`, maxWidth: 320}),
    }
  } catch {
    return undefined
  }
}

function DrawnDiagram({svg, className}: {svg: string; className: string}) {
  // oxlint-disable-next-line react/no-danger
  return <div className={className} dangerouslySetInnerHTML={{__html: svg}} />
}

export function Mermaid({chart}: {chart: string}) {
  const id = useId().replaceAll(/[^\w-]/g, '')
  const fontFamily = useSyncExternalStore(subscribeToFonts, () => readLoadedFont('--font-sans'), readServerFont)
  const fontFamilyMono = useSyncExternalStore(subscribeToFonts, () => readLoadedFont('--font-mono'), readServerFont)
  const drawn = drawDiagram(chart, id, {fontFamily, fontFamilyMono})
  if (!drawn) {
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
  if (drawn.narrow.width >= drawn.wide.width) {
    return <DrawnDiagram className={FRAME} svg={drawn.wide.svg} />
  }
  return (
    <div className={`@container ${FRAME}`}>
      <DrawnDiagram className="@max-xl:hidden" svg={drawn.wide.svg} />
      <DrawnDiagram className="@xl:hidden" svg={drawn.narrow.svg} />
    </div>
  )
}
