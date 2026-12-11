import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {Tooltip as Ark} from '@ark-ui/solid/tooltip'
import {createContext, mergeProps, onCleanup, splitProps, useContext, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {LayerPortal} from './layer-portal.js'
import {listenToTriggerGestures} from './tooltip-gestures.js'
import {createTooltipMachine, type TooltipMachine, type TooltipTimings} from './tooltip-machine.js'
import {popIn, sideFromPlacement} from './tooltip-motion.js'

export type TooltipProviderProps = Partial<TooltipTimings> & {children: JSX.Element}

export type TooltipProviderValue = {
  machine: TooltipMachine
  activeBox: (key: string) => HTMLDivElement | null
}

const DEFAULT_TIMINGS: TooltipTimings = {openDelay: 400, warmWindow: 300}

const POSITIONER = 'z-2147483647 pointer-events-none'
const BOX =
  'relative flex items-center rounded-lg bg-base color-base pad-optical-2 text-chat-base font-medium leading-tight tracking-chat-tight shadow-tooltip focus-visible:outline-none'

const ProviderContext = createContext<TooltipProviderValue>()

export function useTooltipProvider(): TooltipProviderValue | undefined {
  return useContext(ProviderContext)
}

export function TooltipProvider(props: TooltipProviderProps): JSX.Element {
  const [local, ownTimings] = splitProps(props, ['children'])
  const timings = mergeProps(DEFAULT_TIMINGS, ownTimings)
  const machine = createTooltipMachine({timings, environment: useEnvironmentContext()})
  const [mounted, setMounted] = createStore<{box: HTMLDivElement | null}>({box: null})
  listenToTriggerGestures(machine)
  const value: TooltipProviderValue = {
    machine,
    activeBox: (key) => (machine.active.trigger()?.key === key ? mounted.box : null),
  }
  const mountBox = (box: HTMLDivElement) => {
    setMounted('box', box)
    onCleanup(() => setMounted('box', null))
    popInWhenCold(machine, box)
  }
  return (
    <ProviderContext.Provider value={value}>
      {local.children}
      <LayerPortal>
        <Ark.RootProvider value={machine.api} lazyMount unmountOnExit>
          <Ark.Positioner class={POSITIONER}>
            <Ark.Content class={BOX} ref={mountBox}>
              <Ark.Arrow class="tooltip-arrow">
                <span />
              </Ark.Arrow>
            </Ark.Content>
          </Ark.Positioner>
        </Ark.RootProvider>
      </LayerPortal>
    </ProviderContext.Provider>
  )
}

function popInWhenCold(machine: TooltipMachine, box: HTMLDivElement): void {
  if (machine.entrance() !== 'cold') return
  const placement = box.dataset.placement ?? machine.active.member()?.props.positioning?.placement
  popIn({element: box, side: sideFromPlacement(placement)})
}
