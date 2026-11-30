import {useLocation} from '@tanstack/solid-router'
import {FocusTrap} from '@conciv/ui-kit-system'
import {createMemo, type JSX, type ParentProps} from 'solid-js'
import {createActiveElement} from '@solid-primitives/active-element'
import {PLUGIN_OVERLAY_ATTR} from '@conciv/types/ui-types'
import {useEnvironment, useLayers} from '../app/context.js'
import {makePanelComposerFocus, PanelComposerFocusContext} from '../app/panel-focus.js'
import type {ComposerInputHandle} from '../pane/composer-input-adapter.js'
import {hostFocusTarget} from '../lib/host-focus.js'
import {usePanelChrome} from '../app/panel-chrome.js'

function focusedOverlay(): Element | null {
  return document.activeElement?.closest(`[${PLUGIN_OVERLAY_ATTR}]`) ?? null
}

function focusInPanel(rootNode: Node): boolean {
  const active = rootNode instanceof ShadowRoot ? rootNode.activeElement : document.activeElement
  return active?.closest('[data-conciv-panel]') != null
}

export function PanelFocusTrap(props: ParentProps<{open: boolean; docked: boolean}>): JSX.Element {
  const layers = useLayers()
  const environment = useEnvironment()
  const panelChrome = usePanelChrome()
  const composerFocus = makePanelComposerFocus()
  const overlaysKeepFocus = [focusedOverlay]
  const activeElement = createActiveElement()
  const hostHoldsFocus = createMemo(() => {
    const widget = panelChrome.widget()
    return activeElement() !== null && widget !== undefined && hostFocusTarget(widget) !== null
  })
  const restoringFocus = useLocation({select: (location) => location.state.restoreFocus !== undefined})
  const trapOff = (): boolean => props.docked || !props.open || layers.anyOpen() || hostHoldsFocus()
  const focusStaysPut = (): boolean => restoringFocus() || focusInPanel(environment.rootNode) || hostHoldsFocus()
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
