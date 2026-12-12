import {createRenderEffect, For, onCleanup, untrack, type Accessor} from 'solid-js'
import {PLUGIN_OVERLAY_ATTR} from '@conciv/types/ui-types'
import {themeClasses, type HostTheme} from '../../lib/color-scheme'
import {createStyleSheet} from '@internal/frontend-app-api/lib/style-sheet'
import {widgetSheet} from '../../lib/widget-styles'
import {WIDGET_LAYER} from '../../lib/widget-layer'
import {AdoptedStyle} from '@internal/frontend-app-api/plugin/render'

export type OverlayLayer = {
  readonly host: HTMLElement
  readonly root: ShadowRoot
  readonly element: HTMLElement
  readonly pluginStyles: Accessor<readonly string[]>
}

export function openOverlayLayer(
  styles: readonly string[] | undefined,
  pluginStyles: Accessor<readonly string[]>,
): OverlayLayer {
  const host = document.createElement('div')
  host.setAttribute(PLUGIN_OVERLAY_ATTR, '')
  Object.assign(host.style, {position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: String(WIDGET_LAYER - 1)})
  const root = host.attachShadow({mode: 'open'})
  const shared = widgetSheet()
  root.adoptedStyleSheets = styles === undefined ? [shared] : [shared, createStyleSheet(styles.join('\n'))]
  const element = document.createElement('div')
  root.append(element)
  document.body.append(host)

  return {host, root, element, pluginStyles}
}

export function PluginOverlayLayer(props: {layer: OverlayLayer; theme: Accessor<HostTheme>}) {
  const layer = untrack(() => props.layer)

  createRenderEffect(() => {
    const theme = themeClasses(props.theme())
    layer.host.className = theme
    layer.element.className = `font-chat color-base ${theme}`
  })
  onCleanup(() => layer.host.remove())

  return <For each={layer.pluginStyles()}>{(css) => <AdoptedStyle root={layer.root} css={css} />}</For>
}
