import {For, createUniqueId, type Component, type JSX} from 'solid-js'
import AppWindow from 'lucide-solid/icons/app-window'
import ArrowLeft from 'lucide-solid/icons/arrow-left'
import ArrowRight from 'lucide-solid/icons/arrow-right'
import Check from 'lucide-solid/icons/check'
import PanelsTopLeft from 'lucide-solid/icons/panels-top-left'
import {Button, LIST_PANEL_ITEM, Menu, TooltipIconButtonSlot} from '@conciv/ui-kit-system'
import {morph} from '../../lib/morph.js'
import {DockSchema, type Dock, type DockHost} from './dock.js'

const MENU_LABEL = 'Panel position'
const ITEM = `${LIST_PANEL_ITEM} gap-2 data-highlighted:bg-chat-fill-strong data-highlighted:text-chat-text`
const ITEM_ICON = 'ms-auto inline-flex text-chat-text-3'
const ITEM_CHECK = 'inline-flex text-chat-accent'

export const POSITIONS: {value: Dock; label: string; icon: Component<{class?: string}>}[] = [
  {value: 'float', label: 'Floating', icon: AppWindow},
  {value: 'left', label: 'Left', icon: ArrowLeft},
  {value: 'right', label: 'Right', icon: ArrowRight},
]

export function chooseDock(options: {dock: DockHost; value: string}): void {
  const parsed = DockSchema.safeParse(options.value)
  if (!parsed.success) return
  morph({parts: options.dock.parts(), change: () => options.dock.launcher.set(parsed.data)})
}

export function PositionMenu(props: {dock: DockHost; class: string}): JSX.Element {
  const triggerId = createUniqueId()
  return (
    <Menu.Root ids={{trigger: triggerId}} positioning={{placement: 'bottom-end'}}>
      <TooltipIconButtonSlot id={triggerId} tooltip={MENU_LABEL} side="bottom" size="icon" class={props.class}>
        {(triggerProps) => (
          <Menu.Trigger
            asChild={(menuProps) => (
              <Button {...triggerProps(menuProps())} variant="plain" size="none">
                <PanelsTopLeft class="size-4 block" strokeWidth={1.75} aria-hidden="true" />
              </Button>
            )}
          />
        )}
      </TooltipIconButtonSlot>
      <Menu.Positioner>
        <Menu.Content aria-label={MENU_LABEL}>
          <Menu.RadioItemGroup
            value={props.dock.side() ?? 'float'}
            onValueChange={(details) => chooseDock({dock: props.dock, value: details.value})}
          >
            <Menu.ItemGroupLabel>Position</Menu.ItemGroupLabel>
            <For each={POSITIONS}>
              {(position) => (
                <Menu.RadioItem value={position.value} class={ITEM}>
                  <Menu.ItemText>{position.label}</Menu.ItemText>
                  <span class={ITEM_ICON} aria-hidden="true">
                    <position.icon class="size-4" />
                  </span>
                  <Menu.ItemIndicator class={ITEM_CHECK}>
                    <Check class="size-3.5" aria-hidden="true" />
                  </Menu.ItemIndicator>
                </Menu.RadioItem>
              )}
            </For>
          </Menu.RadioItemGroup>
        </Menu.Content>
      </Menu.Positioner>
    </Menu.Root>
  )
}
