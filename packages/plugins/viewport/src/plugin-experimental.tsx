import {onCleanup} from 'solid-js'
import {createStore} from 'solid-js/store'
import {z} from 'zod'
import {Contract, createKeyed, Panel, Plugin, Slot, Style, type PanelTab} from '@conciv/frontend-plugin-api'
import {PageOperation} from '@conciv/frontend-plugin-api/page'
import pluginCss from './.generated/css.js'
import {viewportErrors} from './errors/errors.js'
import type {Size, ViewportState} from './rpc.js'
import {install} from './runtime.js'
import {ViewportCanvas} from './viewport-canvas.js'
import {ViewportMachine} from './viewport-machine.js'
import {presetId, SizeInput, ViewportControls, ViewportPanel} from './viewport-panel.js'

const GET_OPERATION = 'viewport.get'

const SET_OPERATION = 'viewport.set'

const SetInput = z.object({size: SizeInput.nullable()})

const KeptSize = z.object({size: SizeInput.nullable()})

type MachineEffect = ReturnType<typeof ViewportMachine.transition>['effects'][number]

type ViewportApi = {
  readonly size: () => Size | null
  readonly set: (size: Size | null) => void
}

export const ViewportContract = Contract.define<ViewportApi, 'viewport'>('viewport')

function reasonFor(cause: unknown): ViewportMachine.ErrorCode {
  const code = typeof cause === 'object' && cause !== null ? Object.getOwnPropertyDescriptor(cause, 'code') : undefined
  return code?.value === viewportErrors.NO_RUNTIME.code ? 'NO_RUNTIME' : 'APPLY_FAILED'
}

function liveSize(state: ViewportMachine.State): Size | null {
  return state.status === 'on' ? state.size : null
}

function sameSize(one: Size | null, other: Size | null): boolean {
  if (one === null || other === null) return one === other
  return one.width === other.width && one.height === other.height
}

const viewport: Plugin.Definition = Plugin.define({
  setup(ctx) {
    ctx.add(Style, pluginCss)
    const key = `page.${ctx.browserTab.id}`
    const kept = ctx.storage.store(key, {schema: KeptSize, initial: {size: null}, scope: 'project'})
    const machine = {state: ViewportMachine.initial}
    const [view, setView] = createStore<{size: Size | null; busy: boolean}>({size: null, busy: false})

    const run = (effect: MachineEffect): void => {
      if (effect.type === 'report-failed') {
        ctx.toast.show({title: viewportErrors[effect.error].message, variant: 'error'})
        return
      }
      const size = effect.type === 'apply' ? effect.size : null
      try {
        install().set(size)
      } catch (error) {
        ctx.log.error({message: 'the page could not be shown at that viewport size', action: 'viewport', error})
        dispatch({type: 'failed', attempt: effect.attempt, error: reasonFor(error)})
        return
      }
      dispatch({type: 'applied', attempt: effect.attempt, size})
    }

    const dispatch = (event: ViewportMachine.Event): void => {
      const next = ViewportMachine.transition(machine.state, event)
      machine.state = next.state
      const size = liveSize(next.state)
      setView({
        size: size === null ? null : {width: size.width, height: size.height},
        busy: next.state.status === 'applying' || next.state.status === 'clearing',
      })
      for (const effect of next.effects) run(effect)
    }

    const shown = () => view.size

    const answer = (): ViewportState => ({tabId: ctx.browserTab.id, size: shown(), presetId: presetId(shown())})

    const choose = (size: Size | null): ViewportState => {
      dispatch({type: 'requested', size})
      const now = shown()
      if (now === null) ctx.storage.remove(key, {scope: 'project'})
      else kept.set({size: now})
      return answer()
    }

    createKeyed(
      () => (kept.ready() ? (kept.value?.size ?? undefined) : undefined),
      (size) => {
        if (!sameSize(size, shown())) dispatch({type: 'requested', size})
      },
      {equals: sameSize},
    )

    onCleanup(() => {
      if (shown() !== null) install().set(null)
      dispatch({type: 'disposed'})
    })

    ctx.add(PageOperation, {
      name: SET_OPERATION,
      run: async (input) => {
        const asked = SetInput.safeParse(input)
        if (!asked.success) throw viewportErrors.SIZE_REFUSED()
        return choose(asked.data.size)
      },
    })
    ctx.add(PageOperation, {name: GET_OPERATION, run: async () => answer()})

    const tab: PanelTab = {
      id: 'viewport',
      title: 'Viewport',
      pinned: true,
      label: () => (
        <>
          <ctx.ui.Icon name="monitor" />
          Viewport
        </>
      ),
    }

    ctx.add(Panel, {
      id: 'viewport',
      region: 'pane',
      list: () => [tab],
      render: () => (
        <ViewportPanel
          ui={ctx.ui}
          size={shown()}
          real={() => ({width: install().real.innerWidth(), height: install().real.innerHeight()})}
          busy={view.busy}
          onPick={(size) => void choose(size)}
        />
      ),
    })

    ctx.add(Slot, {
      at: 'page.overlay',
      hides: false,
      render: () => (
        <ViewportCanvas box={() => install().box()}>
          <ViewportControls
            ui={ctx.ui}
            size={shown()}
            real={() => ({width: install().real.innerWidth(), height: install().real.innerHeight()})}
            busy={view.busy}
            onPick={(size) => void choose(size)}
          />
        </ViewportCanvas>
      ),
    })

    ctx.provide(ViewportContract, {size: shown, set: (size) => void choose(size)})
  },
})

export default viewport
