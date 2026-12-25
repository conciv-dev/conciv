import {createMemo, For, Show, type JSX} from 'solid-js'
import {DesignLayer, DesignLayerCard, type DrawTone, type LayerDeps} from './design-layer.js'

export type {DrawTone, LayerDeps}

const BANNER_STYLE =
  'pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 max-w-md rounded-pill border border-base bg-raised shadow-sm px-3 py-1 text-xs color-muted text-center'

const DIM: Readonly<Record<DrawTone, string>> = {live: '', stale: '', unchecked: 'opacity-70'}

export function DesignOverlayLayer(props: {readonly deps: LayerDeps}): JSX.Element {
  const shown = createMemo(() => props.deps.drawn().drawn)
  const focused = createMemo(() => {
    const id = props.deps.held.state.hovered ?? props.deps.held.state.pinned
    return id === null ? null : (shown().find((one) => one.id === id) ?? null)
  })

  return (
    <Show when={props.deps.held.state.on}>
      <div class={`inset-0 absolute ${DIM[props.deps.tone()]}`}>
        <For each={shown()}>
          {(drawn) => (
            <DesignLayer.Root deps={props.deps} drawn={drawn}>
              <DesignLayer.Box>
                <DesignLayer.Label />
              </DesignLayer.Box>
            </DesignLayer.Root>
          )}
        </For>
      </div>
      <Show when={focused()}>{(drawn) => <DesignLayerCard deps={props.deps} drawn={drawn()} />}</Show>
      <Show when={props.deps.banner()}>{(text) => <div class={BANNER_STYLE}>{text()}</div>}</Show>
    </Show>
  )
}
