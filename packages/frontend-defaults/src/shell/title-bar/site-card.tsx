import {createMemo, For, Show, untrack, type JSX} from 'solid-js'
import {mergeProps} from '@zag-js/solid'
import type {TitlebarItem} from '@conciv/frontend-plugin-api'
import {useLog} from '@conciv/frontend-plugin-api/host'
import {Popover} from '@conciv/ui-kit-system'
import {Icon} from '@conciv/ui-kit-chat'
import {orderTitlebarItems, runTitlebarItem, toneClass} from '../status-group.js'
import {useTitleBar} from './title-bar.js'

const ROW =
  'flex items-start gap-2.5 w-full px-2.5 py-2 rounded-sm bg-transparent border-none text-start text-sm color-base cursor-pointer focus-ring trans-color-bg hover:bg-hover disabled:opacity-40 disabled:cursor-default svg:block svg:shrink-0'
const ROW_LABEL = 'flex-1 min-w-0 break-words'

type Styled = {class?: string}
type RowProps = {asChild: (rowProps: <Own extends object>(own: Own) => Styled & Own) => JSX.Element}

function Row(props: RowProps): JSX.Element {
  return untrack(() => props.asChild((own) => mergeProps({class: ROW}, own)))
}

function StatusRows(props: {items: readonly TitlebarItem[]}): JSX.Element {
  const titleBar = useTitleBar()
  const log = useLog()
  const ordered = createMemo(() => orderTitlebarItems(props.items))
  return (
    <Show when={!(titleBar?.().roomy ?? false)}>
      <Popover.Context>
        {(popover) => (
          <For each={ordered()}>
            {(item) => (
              <Row
                asChild={(rowProps) => (
                  <button
                    type="button"
                    {...rowProps({
                      title: item.title,
                      disabled: item.run === undefined,
                      'aria-busy': item.busy,
                      'aria-pressed': item.pressed,
                      onClick: () => {
                        runTitlebarItem(item, log)
                        popover().setOpen(false)
                      },
                    })}
                  >
                    <Icon name={item.icon} class={toneClass(item.tone)} />
                    <span class={ROW_LABEL}>{item.label}</span>
                  </button>
                )}
              />
            )}
          </For>
        )}
      </Popover.Context>
    </Show>
  )
}

function Narrow(props: {children: JSX.Element}): JSX.Element {
  const titleBar = useTitleBar()
  return <Show when={!(titleBar?.().roomy ?? false)}>{props.children}</Show>
}

export const SiteCard = {Row, StatusRows, Narrow}
