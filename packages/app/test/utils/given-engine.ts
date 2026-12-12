import {openBrowserDraftStore, type WidgetOptions} from '@internal/frontend-defaults'
import type {FakeEngine} from '@internal/test-utils'
import {builtins} from '../../src/widget.js'

export function givenEngine(engine: FakeEngine, options: Pick<WidgetOptions, 'navigation' | 'plugins'>): WidgetOptions {
  return {
    engine: {kind: 'bound', apiBase: engine.apiBase, connection: engine.connection},
    builtins,
    draftStore: openBrowserDraftStore,
    ...options,
  }
}
