import {plainLog} from '@internal/log'
import {consoleWrite} from '@internal/log/client'
import {readLogLevel} from '@conciv/types/config-types'
import {createElement, Fragment, type ComponentChild, type JSX} from 'preact'
import {createPortal} from 'preact/compat'
import {useEffect, useRef, useState} from 'preact/hooks'
import {createConciv, type ConcivInit} from '@conciv/app'
import {listenForPortals} from '@conciv/frontend-plugin-api'
import {PORTAL_EVENT} from './portals.js'

export type {ConcivInit, ConcivSettingsInit} from '@conciv/app'

export {preactRender} from './portals.js'

export type ConcivWidgetProps = ConcivInit

type Portal = {
  readonly key: number
  readonly element: HTMLElement
  readonly node: ComponentChild
}

const REFERENCE_FIELDS: ReadonlyArray<'plugins' | 'grabProvider' | 'engineToken' | 'engine'> = [
  'plugins',
  'grabProvider',
  'engineToken',
  'engine',
]

export function ConcivWidget(props: ConcivWidgetProps): JSX.Element {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const [portals, setPortals] = useState<readonly Portal[]>([])
  const nextKey = useRef(0)
  const configKey = JSON.stringify({
    id: props.id,
    apiBase: props.apiBase,
    settings: props.settings,
    logLevel: props.logLevel,
  })
  const init: ConcivInit = {
    id: props.id,
    apiBase: props.apiBase,
    settings: props.settings,
    plugins: props.plugins,
    grabProvider: props.grabProvider,
    engineToken: props.engineToken,
    engine: props.engine,
    logLevel: props.logLevel,
  }
  const [config, setConfig] = useState({key: configKey, init})
  if (config.key !== configKey || REFERENCE_FIELDS.some((field) => config.init[field] !== props[field]))
    setConfig({key: configKey, init})
  useEffect(() => {
    if (!host) return
    const stopListening = listenForPortals<ComponentChild>(host, PORTAL_EVENT, (element, node) => {
      nextKey.current += 1
      const portal: Portal = {key: nextKey.current, element, node}
      setPortals((current) => [...current, portal])
      return () => setPortals((current) => current.filter((entry) => entry !== portal))
    })
    const handle = createConciv(config.init)
    handle.mount(host).catch((error: unknown) =>
      plainLog(consoleWrite({level: readLogLevel({config: config.init.logLevel}), service: 'conciv-preact'})).error(
        'the widget failed to mount',
        {
          action: 'widget',
          cause: error,
        },
      ),
    )
    return () => {
      handle.unmount()
      stopListening()
    }
  }, [host, config])
  return createElement(
    Fragment,
    null,
    createElement('div', {ref: setHost}),
    portals.map((portal) => createElement(Fragment, {key: portal.key}, createPortal(portal.node, portal.element))),
  )
}
