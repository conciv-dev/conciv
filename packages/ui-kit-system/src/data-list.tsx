import {createContext, splitProps, useContext, type JSX} from 'solid-js'
import {ark, type HTMLArkProps} from '@ark-ui/solid/factory'
import {cva} from 'class-variance-authority'

type DataListOrientation = 'horizontal' | 'vertical'

const root = cva('flex flex-col m-0 min-w-0 font-chat text-chat-sm', {
  variants: {orientation: {horizontal: 'gap-2', vertical: 'gap-3'}},
})
const item = cva('flex min-w-0', {
  variants: {orientation: {horizontal: 'items-baseline gap-4', vertical: 'flex-col gap-0.5'}},
})
const itemLabel = cva('flex items-center gap-1 text-chat-text-3', {
  variants: {orientation: {horizontal: 'shrink-0 min-w-30', vertical: ''}},
})
const itemValue = cva('flex flex-1 items-center gap-1 m-0 min-w-0 text-chat-text [overflow-wrap:anywhere]')

function defaultOrientation(): DataListOrientation {
  return 'horizontal'
}

const OrientationContext = createContext(defaultOrientation)

function Root(props: HTMLArkProps<'dl'> & {orientation?: DataListOrientation}): JSX.Element {
  const [local, rest] = splitProps(props, ['class', 'orientation'])
  const orientation = () => local.orientation ?? 'horizontal'
  return (
    <OrientationContext.Provider value={orientation}>
      <ark.dl
        data-scope="data-list"
        data-part="root"
        data-orientation={orientation()}
        {...rest}
        class={root({orientation: orientation(), class: local.class})}
      />
    </OrientationContext.Provider>
  )
}

function Item(props: HTMLArkProps<'div'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  const orientation = useContext(OrientationContext)
  return (
    <ark.div
      data-scope="data-list"
      data-part="item"
      {...rest}
      class={item({orientation: orientation(), class: local.class})}
    />
  )
}

function ItemLabel(props: HTMLArkProps<'dt'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  const orientation = useContext(OrientationContext)
  return (
    <ark.dt
      data-scope="data-list"
      data-part="item-label"
      {...rest}
      class={itemLabel({orientation: orientation(), class: local.class})}
    />
  )
}

function ItemValue(props: HTMLArkProps<'dd'>): JSX.Element {
  const [local, rest] = splitProps(props, ['class'])
  return <ark.dd data-scope="data-list" data-part="item-value" {...rest} class={itemValue({class: local.class})} />
}

export const DataList = {Root, Item, ItemLabel, ItemValue}
