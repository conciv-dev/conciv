import {Suspense, useId} from 'react'
import {ClientOnly} from '@tanstack/react-router'
import {useSuspenseQuery} from '@tanstack/react-query'
import {CodeBlock, Pre} from './fumadocs/codeblock'

const NARROW_WIDTH = 320

type Chart = {wide: string; narrow?: string}

function pageFonts(): {fontFamily?: string; fontFamilyMono?: string} {
  const style = getComputedStyle(document.documentElement)
  return {
    fontFamily: style.getPropertyValue('--font-sans').trim() || undefined,
    fontFamilyMono: style.getPropertyValue('--font-mono').trim() || undefined,
  }
}

async function drawChart(chart: string, id: string): Promise<Chart | null> {
  const diagrams = await import('pele/lazy').catch((error: unknown) => {
    console.error('the diagram renderer did not load', error)
    return null
  })
  if (diagrams === null) return null
  try {
    if (!(await diagrams.load(diagrams.detectType(chart)))) return null
    await document.fonts.ready
    const fonts = pageFonts()
    const wide = diagrams.render(chart, {...fonts, idPrefix: id})
    const narrow = diagrams.render(chart, {...fonts, idPrefix: `${id}narrow`, maxWidth: NARROW_WIDTH})
    return narrow.width >= wide.width ? {wide: wide.svg} : {wide: wide.svg, narrow: narrow.svg}
  } catch (error) {
    if (!(error instanceof diagrams.PeleError)) console.error('a diagram could not be drawn', error)
    return null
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
  const {data: drawn} = useSuspenseQuery({
    queryKey: ['pele', id, chart],
    queryFn: () => drawChart(chart, id),
    staleTime: Infinity,
    gcTime: Infinity,
  })

  if (drawn === null) {
    return (
      <CodeBlock title="Mermaid">
        <Pre>{chart}</Pre>
      </CodeBlock>
    )
  }

  if (drawn.narrow === undefined) return <Svg svg={drawn.wide} />

  return (
    <div className="@container">
      <Svg className="@max-xl:hidden" svg={drawn.wide} />
      <Svg className="@xl:hidden" svg={drawn.narrow} />
    </div>
  )
}

export function Mermaid({chart}: {chart: string}) {
  return (
    <ClientOnly>
      <Suspense>
        <Diagram chart={chart} />
      </Suspense>
    </ClientOnly>
  )
}
