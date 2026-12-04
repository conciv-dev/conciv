import {Effect} from 'effect'
import {devtoolsChannel} from './devtools-channel.js'
import {DEVTOOLS, type Devtool} from './devtools-flight-machine.js'
import type {ButtonsRecord} from './rpc.js'

const VIRTUAL_PREFIX = 'virtual:conciv-tanstack-devtools/'
const BUTTON_PREFIX = `${VIRTUAL_PREFIX}button/`

const PANELS = {
  router: "export {TanStackRouterDevtoolsPanel} from '@tanstack/react-router-devtools'",
  query: "export {ReactQueryDevtoolsPanel} from '@tanstack/react-query-devtools'",
} as const

const BUTTONS = {
  router: {from: '@tanstack/react-router-devtools', component: 'TanStackRouterDevtools'},
  query: {from: '@tanstack/react-query-devtools', component: 'ReactQueryDevtools'},
  unified: {from: '@tanstack/react-devtools', component: 'TanStackDevtools'},
} as const satisfies Record<Devtool, {from: string; component: string}>

type Panel = keyof typeof PANELS

function isPanel(name: string): name is Panel {
  return Object.hasOwn(PANELS, name)
}

function readPanel(id: string): Panel | null {
  const name = id.startsWith(VIRTUAL_PREFIX) ? id.slice(VIRTUAL_PREFIX.length) : ''
  return isPanel(name) ? name : null
}

function readButton(id: string): Devtool | null {
  const name = id.startsWith(`\0${BUTTON_PREFIX}`) ? id.slice(BUTTON_PREFIX.length + 1) : ''
  return DEVTOOLS.find((devtool) => devtool === name) ?? null
}

function writePanelModule(panel: Panel): string {
  return ["export {createElement} from 'react'", "export {createRoot} from 'react-dom/client'", PANELS[panel]].join(
    '\n',
  )
}

function writeButtonModule(devtool: Devtool, shown: boolean): string {
  const {from, component} = BUTTONS[devtool]
  const text = JSON.stringify
  const render =
    devtool === 'unified'
      ? 'createElement(Devtools, {...props, key: String(shown), config: {...props.config, triggerHidden: !shown}})'
      : 'shown ? createElement(Devtools, props) : null'
  return [
    "import {createElement, useEffect, useRef, useState} from 'react'",
    `import {${component} as Devtools} from ${text(from)}`,
    `export * from ${text(from)}`,
    `export function ${component}(props) {`,
    '  const element = useRef(null)',
    `  const [shown, setShown] = useState(${text(shown)})`,
    '  useEffect(() => {',
    `    const announce = () => document.dispatchEvent(new CustomEvent(${text(devtoolsChannel.announce)}, {composed: true, detail: {devtool: ${text(devtool)}, element: element.current, show: setShown}}))`,
    '    announce()',
    `    document.addEventListener(${text(devtoolsChannel.ask)}, announce)`,
    '    return () => {',
    `      document.removeEventListener(${text(devtoolsChannel.ask)}, announce)`,
    `      document.dispatchEvent(new CustomEvent(${text(devtoolsChannel.gone)}, {composed: true, detail: {devtool: ${text(devtool)}}}))`,
    '    }',
    '  }, [])',
    `  return createElement('div', {ref: element}, ${render})`,
    '}',
  ].join('\n')
}

function isOwnModule(importer: string | undefined): boolean {
  return importer?.startsWith(`\0${VIRTUAL_PREFIX}`) ?? false
}

function resolveButton(id: string, importer: string | undefined): string | null {
  if (isOwnModule(importer)) return null
  const devtool = DEVTOOLS.find((name) => BUTTONS[name].from === id)
  return devtool === undefined ? null : `\0${BUTTON_PREFIX}${devtool}`
}

export function devtoolsHooks<E>(saved: Effect.Effect<ButtonsRecord, E>) {
  return {
    resolveId: (id: string, importer: string | undefined) =>
      Effect.succeed(readPanel(id) === null ? resolveButton(id, importer) : `\0${id}`),
    load: (id: string) => {
      const button = readButton(id)
      if (button !== null)
        return saved.pipe(Effect.map((record) => writeButtonModule(button, record.buttons[button] !== 'hidden')))
      const panel = id.startsWith('\0') ? readPanel(id.slice(1)) : null
      return Effect.succeed(panel === null ? null : writePanelModule(panel))
    },
  }
}
