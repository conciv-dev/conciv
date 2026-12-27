import {createEffect, onCleanup, Show, splitProps, type ComponentProps, type JSX} from 'solid-js'
import {Dynamic} from 'solid-js/web'
import type {AppIconName} from '@conciv/frontend-plugin-api'
import {isDocument, isShadowRoot} from '@conciv/ui-kit-system'
import {getIcon, isIconName} from './catalog.js'
import {isRegisteredIconName, type RegisteredIconName} from './registry.js'
import {useIconRegistry} from './icon-registry-provider.js'

export interface IconProps extends ComponentProps<'svg'> {
  name: AppIconName | RegisteredIconName | (string & {})
}

export function Icon(props: IconProps): JSX.Element {
  const [split, rest] = splitProps(props, ['name'])
  const registered = () => (isRegisteredIconName(split.name) ? split.name : undefined)
  const iconName = (): AppIconName => (isIconName(split.name) ? split.name : 'plus')

  return (
    <Show
      when={registered()}
      fallback={<Dynamic component={getIcon(iconName())} {...rest} aria-hidden={rest['aria-hidden'] ?? 'true'} />}
    >
      {(name) => <RegisteredIcon {...rest} name={name()} />}
    </Show>
  )
}

function RegisteredIcon(props: ComponentProps<'svg'> & {readonly name: RegisteredIconName}): JSX.Element {
  const [split, rest] = splitProps(props, ['name', 'class'])
  const registry = useIconRegistry()
  const element: {svg?: SVGSVGElement} = {}

  createEffect(() => {
    const name = split.name
    const root = element.svg?.getRootNode()

    if (isDocument(root) || isShadowRoot(root)) onCleanup(registry.mountRegisteredIcon(name, root))
  })

  return (
    <svg
      {...rest}
      ref={(svg) => (element.svg = svg)}
      class={split.class ? `lucide ${split.class}` : 'lucide'}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden={rest['aria-hidden'] ?? 'true'}
    >
      <use href={`#${registry.registeredIconSymbol(split.name)}`} />
    </svg>
  )
}
