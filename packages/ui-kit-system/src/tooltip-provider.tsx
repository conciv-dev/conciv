import {useEnvironmentContext} from '@ark-ui/solid/environment'
import {Tooltip as Ark} from '@ark-ui/solid/tooltip'
import {createContext, mergeProps, onCleanup, useContext, type Accessor, type JSX} from 'solid-js'
import {createStore} from 'solid-js/store'
import {LayerPortal} from './layer-portal.js'
import {listenToTriggerGestures} from './tooltip-gestures.js'
import {
  activeMember,
  activeTrigger,
  createTooltipMachine,
  join,
  leave,
  show,
  type TooltipApi,
  type TooltipMachine,
  type TooltipMember,
  type TooltipTimings,
} from './tooltip-machine.js'
import {popIn, sideFromPlacement} from './tooltip-motion.js'

export type TooltipProviderProps = Partial<TooltipTimings> & {children: JSX.Element}

export type TooltipProviderApi = {
  api: Accessor<TooltipApi>
  activeBox: (key: string) => HTMLDivElement | null
  join: (member: TooltipMember) => void
  leave: (key: string) => void
  show: (value: string) => void
}

const DEFAULT_TIMINGS: TooltipTimings = {openDelay: 400, warmWindow: 300}

const POSITIONER = 'z-2147483647 pointer-events-none'
const BOX =
  'relative flex items-center rounded-lg bg-base color-base pad-optical-2 text-chat-base font-medium leading-tight tracking-chat-tight shadow-tooltip focus-visible:outline-none'
const ARROW = 'tooltip-arrow'
const ARROW_TIP = 'block size-full rotate-45 rounded-xs bg-base'

const ProviderContext = createContext<TooltipProviderApi>()

export function useTooltipProvider(): TooltipProviderApi | undefined {
  return useContext(ProviderContext)
}

export function TooltipProvider(props: TooltipProviderProps): JSX.Element {
  const timings = mergeProps(DEFAULT_TIMINGS, props)
  const machine = createTooltipMachine({timings, environment: useEnvironmentContext()})
  const [label, setLabel] = createStore<{box: HTMLDivElement | null}>({box: null})
  listenToTriggerGestures(machine)
  const provider: TooltipProviderApi = {
    api: machine.api,
    activeBox: (key) => (activeTrigger(machine)?.key === key ? label.box : null),
    join: (member) => join(machine, member),
    leave: (key) => leave(machine, key),
    show: (value) => show(machine, value),
  }
  const mountBox = (box: HTMLDivElement) => {
    setLabel('box', box)
    onCleanup(() => setLabel('box', null))
    popInWhenCold(machine, box)
  }
  return (
    <ProviderContext.Provider value={provider}>
      {props.children}
      <LayerPortal>
        <Ark.RootProvider value={machine.api} lazyMount unmountOnExit>
          <Ark.Positioner class={POSITIONER}>
            <Ark.Content class={BOX} ref={mountBox}>
              <Ark.Arrow class={ARROW}>
                <span class={ARROW_TIP} />
              </Ark.Arrow>
            </Ark.Content>
          </Ark.Positioner>
        </Ark.RootProvider>
      </LayerPortal>
    </ProviderContext.Provider>
  )
}

function popInWhenCold(machine: TooltipMachine, box: HTMLDivElement): void {
  if (machine.state.entrance !== 'cold') return
  const placement = box.dataset.placement ?? activeMember(machine)?.props.positioning?.placement
  popIn({element: box, side: sideFromPlacement(placement)})
}
