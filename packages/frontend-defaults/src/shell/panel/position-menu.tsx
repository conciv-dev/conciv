import {For, createUniqueId, type JSX} from 'solid-js'
import Check from 'lucide-solid/icons/check'
import PanelBottom from 'lucide-solid/icons/panel-bottom'
import PanelLeft from 'lucide-solid/icons/panel-left'
import PanelRight from 'lucide-solid/icons/panel-right'
import PanelTop from 'lucide-solid/icons/panel-top'
import PanelsTopLeft from 'lucide-solid/icons/panels-top-left'
import PictureInPicture2 from 'lucide-solid/icons/picture-in-picture-2'
import {Button, Menu, TooltipIconButtonSlot} from '@conciv/ui-kit-system'
import {z} from 'zod'
import {ICON, ICON_STROKE} from '../../lib/classes.js'
import type {PanelPlace} from './place.js'

const MENU_LABEL = 'Panel position'

const PositionSchema = z.enum(['float', 'top', 'bottom', 'left', 'right'])
type Position = z.infer<typeof PositionSchema>

export const POSITIONS: {value: Position; label: string; icon: typeof PanelTop}[] = [
  {value: 'float', label: 'Floating', icon: PictureInPicture2},
  {value: 'top', label: 'Top', icon: PanelTop},
  {value: 'bottom', label: 'Bottom', icon: PanelBottom},
  {value: 'left', label: 'Left', icon: PanelLeft},
  {value: 'right', label: 'Right', icon: PanelRight},
]

export function readPosition(place: PanelPlace): Position {
  const settled = place.api().value
  return settled.kind === 'docked' ? settled.edge : 'float'
}

export function chooseDock(options: {place: PanelPlace; value: string}): void {
  const parsed = PositionSchema.safeParse(options.value)
  if (!parsed.success) return
  const api = options.place.api()
  if (parsed.data === 'float') api.float()
  else api.dock(parsed.data)
}

export function PositionMenu(props: {place: PanelPlace; class: string}): JSX.Element {
  const triggerId = createUniqueId()
  return (
    <Menu.Root ids={{trigger: triggerId}} positioning={{placement: 'bottom-end'}}>
      <TooltipIconButtonSlot id={triggerId} tooltip={MENU_LABEL} side="bottom" size="md" class={props.class}>
        {(triggerProps) => (
          <Menu.Trigger
            asChild={(menuProps) => (
              <Button {...triggerProps(menuProps())} variant="plain" size="none">
                <PanelsTopLeft class={ICON} strokeWidth={ICON_STROKE} aria-hidden="true" />
              </Button>
            )}
          />
        )}
      </TooltipIconButtonSlot>
      <Menu.Positioner>
        <Menu.Content aria-label={MENU_LABEL}>
          <Menu.RadioItemGroup
            value={readPosition(props.place)}
            onValueChange={(details) => chooseDock({place: props.place, value: details.value})}
          >
            <Menu.ItemGroupLabel>Position</Menu.ItemGroupLabel>
            <For each={POSITIONS}>
              {(position) => (
                <Menu.RadioItem value={position.value}>
                  <position.icon class="color-faint" strokeWidth={ICON_STROKE} aria-hidden="true" />
                  <Menu.ItemText>{position.label}</Menu.ItemText>
                  <Menu.ItemIndicator>
                    <Check strokeWidth={ICON_STROKE} aria-hidden="true" />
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
