import {Effect} from 'effect'
import {
  DEVTOOLS_ANNOUNCE_EVENT,
  DEVTOOLS_ASK_EVENT,
  DEVTOOLS_GONE_EVENT,
  DEVTOOLS_SHOWN_EVENT,
} from './devtools-channel.js'
import {DEVTOOLS, type Devtool} from './devtools-flight-machine.js'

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

function writeButtonModule(devtool: Devtool): string {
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
    '  const [shown, setShown] = useState(null)',
    '  useEffect(() => {',
    `    const announce = () => window.dispatchEvent(new CustomEvent(${text(DEVTOOLS_ANNOUNCE_EVENT)}, {detail: {devtool: ${text(devtool)}, element: element.current}}))`,
    `    const show = (event) => { if (event.detail.devtool === ${text(devtool)}) setShown(event.detail.shown) }`,
    `    window.addEventListener(${text(DEVTOOLS_SHOWN_EVENT)}, show)`,
    `    window.addEventListener(${text(DEVTOOLS_ASK_EVENT)}, announce)`,
    '    announce()',
    '    return () => {',
    `      window.removeEventListener(${text(DEVTOOLS_SHOWN_EVENT)}, show)`,
    `      window.removeEventListener(${text(DEVTOOLS_ASK_EVENT)}, announce)`,
    `      window.dispatchEvent(new CustomEvent(${text(DEVTOOLS_GONE_EVENT)}, {detail: {devtool: ${text(devtool)}}}))`,
    '    }',
    '  }, [])',
    `  return createElement('div', {ref: element}, shown === null ? null : ${render})`,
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

export function devtoolsHooks() {
  return {
    resolveId: (id: string, importer: string | undefined) =>
      Effect.succeed(readPanel(id) === null ? resolveButton(id, importer) : `\0${id}`),
    load: (id: string) => {
      const button = readButton(id)
      if (button !== null) return Effect.succeed(writeButtonModule(button))
      const panel = id.startsWith('\0') ? readPanel(id.slice(1)) : null
      return Effect.succeed(panel === null ? null : writePanelModule(panel))
    },
  }
}
