import {useId} from 'react'
import {parse, render} from 'pele'
import {CodeBlock, Pre} from 'fumadocs-ui/components/codeblock'

const FRAME = 'not-prose my-6 overflow-x-auto [&_svg]:mx-auto [&_svg]:block xl:docs-breakout'

function drawDiagram(chart: string, id: string) {
  try {
    const model = parse(chart)
    const options = {linkRel: 'noopener nofollow'}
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
  const drawn = drawDiagram(chart, id)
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
