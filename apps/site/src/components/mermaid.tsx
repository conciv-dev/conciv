import {useId} from 'react'
import {ClientOnly} from '@tanstack/react-router'
import {CodeBlock, Pre} from 'fumadocs-ui/components/codeblock'
import {render} from 'pele'

type Chart = {wide: string; narrow?: string}

function drawChart(chart: string, id: string): Chart | undefined {
  try {
    const wide = render(chart, {idPrefix: id})
    const narrow = render(chart, {idPrefix: `${id}narrow`, maxWidth: 320})
    return narrow.width >= wide.width ? {wide: wide.svg} : {wide: wide.svg, narrow: narrow.svg}
  } catch {
    return undefined
  }
}

function Svg({svg, className}: {svg: string; className?: string}) {
  return (
    <div
      className={className}
      ref={(element) => {
        const parsed = new DOMParser().parseFromString(svg, 'text/html').body
        element?.replaceChildren(...Array.from(parsed.childNodes, (node) => document.importNode(node, true)))
      }}
    />
  )
}

function Diagram({chart}: {chart: string}) {
  const id = useId()
  const drawn = drawChart(chart, id)

  if (drawn === undefined) {
    return (
      <CodeBlock title="Mermaid">
        <Pre>{chart}</Pre>
      </CodeBlock>
    )
  }

  if (drawn.narrow === undefined) return <Svg svg={drawn.wide} />

  return (
    <div className="@container">
      <Svg className="@max-[600px]:hidden" svg={drawn.wide} />
      <Svg className="@min-[600px]:hidden" svg={drawn.narrow} />
    </div>
  )
}

export function Mermaid({chart}: {chart: string}) {
  return (
    <ClientOnly>
      <Diagram chart={chart} />
    </ClientOnly>
  )
}
