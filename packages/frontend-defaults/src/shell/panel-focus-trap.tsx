import {usePanel} from '../lib/panel.js'
import {hostFocusTarget} from '../lib/host-focus.js'
import {PLUGIN_OVERLAY_ATTR} from '@conciv/types/ui-types'
import {createMemo, type JSX, type ParentProps} from 'solid-js'
import {useLayers} from '@internal/frontend-app-api/lib/layers'
import {createActiveElement} from '@solid-primitives/active-element'
import {FocusTrap, useEnvironmentContext} from '@conciv/ui-kit-system'
import type {ComposerInputHandle} from '../pane/composer-input-adapter.js'
import {makePanelComposerFocus, PanelComposerFocusContext} from '../app/panel-focus.js'

function focusedOverlay(): Element | null {
  return document.activeElement?.closest(`[${PLUGIN_OVERLAY_ATTR}]`) ?? null
}

function focusInPanel(rootNode: Node, layer: ParentNode | undefined): boolean {
  const active = rootNode instanceof ShadowRoot ? rootNode.activeElement : document.activeElement
  if (active === null) return false
  return active.closest('[data-conciv-panel]') != null || layer?.contains(active) === true
}

export function PanelFocusTrap(props: ParentProps<{open: boolean; docked: boolean}>): JSX.Element {
  const layers = useLayers()
  const rootNode = useEnvironmentContext()().getRootNode()
  const panel = usePanel()
  const composerFocus = makePanelComposerFocus()
  const layerKeepsFocus = (): Element | null => {
    const layer = panel.layer()
    return layer instanceof Element ? layer : null
  }
  const overlaysKeepFocus = [focusedOverlay, layerKeepsFocus]
  const activeElement = createActiveElement()
  const hostHoldsFocus = createMemo(() => {
    const widget = panel.widget()
    return activeElement() !== null && widget !== undefined && hostFocusTarget(widget, panel.layer()) !== null
  })
  const trapOff = (): boolean => props.docked || !props.open || layers.anyOpen() || hostHoldsFocus()
  const focusStaysPut = (): boolean => focusInPanel(rootNode, panel.layer()) || hostHoldsFocus()
  const focusComposerOnActivate = (handle: ComposerInputHandle | undefined) => (): false => {
    if (handle && !focusStaysPut()) handle.focus()
    return false
  }

  return (
    <PanelComposerFocusContext.Provider value={composerFocus}>
      <FocusTrap
        disabled={trapOff()}
        initialFocus={focusComposerOnActivate(composerFocus.handle())}
        returnFocusOnDeactivate={false}
        persistentElements={overlaysKeepFocus}
      >
        {props.children}
      </FocusTrap>
    </PanelComposerFocusContext.Provider>
  )
}
