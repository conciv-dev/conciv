import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {Tooltip as Ark} from '@ark-ui/solid/tooltip'
import {createContext, mergeProps, onCleanup, splitProps, useContext, type JSX} from 'solid-js'
import {createStore, type SetStoreFunction} from 'solid-js/store'
import {LayerPortal} from './layer-portal.js'
import {createTriggerGestures, type TriggerGestures} from './tooltip-gestures.js'
import {createTooltipMachine, type TooltipMachine, type TooltipTimings} from './tooltip-machine.js'
import {popIn, sideFromPlacement} from './tooltip-motion.js'

export type TooltipProviderProps = Partial<TooltipTimings> & {children: JSX.Element}

export type TooltipProviderValue = {
  machine: TooltipMachine
  gestures: TriggerGestures
  activeBox: (key: string) => HTMLDivElement | null
}

type Box = {element: HTMLDivElement | null}

type BoxMount = {machine: TooltipMachine; setBox: SetStoreFunction<Box>; element: HTMLDivElement}

const DEFAULT_TIMINGS: TooltipTimings = {openDelay: 400, warmWindow: 300}

const POSITIONER = 'z-2147483647 pointer-events-none'
const BOX =
  'relative flex items-center rounded-lg bg-base color-base pad-optical-2 text-chat-base font-medium leading-tight tracking-chat-tight shadow-tooltip origin-trigger focus-visible:outline-none'

const ProviderContext = createContext<TooltipProviderValue>()

export function useTooltipProvider(): TooltipProviderValue | undefined {
  return useContext(ProviderContext)
}

export function TooltipProvider(props: TooltipProviderProps): JSX.Element {
  const [local, ownTimings] = splitProps(props, ['children'])
  const timings = mergeProps(DEFAULT_TIMINGS, ownTimings)
  const machine = createTooltipMachine({timings, environment: useEnvironmentContext()})
  const [box, setBox] = createStore<Box>({element: null})
  const value: TooltipProviderValue = {
    machine,
    gestures: createTriggerGestures(machine),
    activeBox: (key) => (machine.active.trigger()?.key === key ? box.element : null),
  }
  return (
    <ProviderContext.Provider value={value}>
      {local.children}
      <LayerPortal>
        <Ark.RootProvider value={machine.api} lazyMount unmountOnExit>
          <Ark.Positioner class={POSITIONER}>
            <Ark.Content class={BOX} ref={(element) => mountBox({machine, setBox, element})}>
              <Ark.Arrow class="tooltip-arrow">
                <Ark.ArrowTip />
              </Ark.Arrow>
            </Ark.Content>
          </Ark.Positioner>
        </Ark.RootProvider>
      </LayerPortal>
    </ProviderContext.Provider>
  )
}

function mountBox({machine, setBox, element}: BoxMount): void {
  setBox('element', element)
  onCleanup(() => setBox('element', null))
  popInWhenCold(machine, element)
}

function popInWhenCold(machine: TooltipMachine, box: HTMLDivElement): void {
  if (machine.entrance() !== 'cold') return
  popIn({element: box, side: sideFromPlacement(box.dataset.side)})
}
