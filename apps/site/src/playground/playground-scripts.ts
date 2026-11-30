import type {PlaygroundScript} from './script'
import approvalsAllowOnce from './scripts/approvals/allow-once'
import approvalsPermissionCheck from './scripts/approvals/permission-check'
import chatSendAndQueue from './scripts/chat/send-and-queue'
import devServerBuildErrors from './scripts/dev-server/build-errors'
import docsAsk from './scripts/docs/ask'
import gettingStartedAskAboutPage from './scripts/getting-started/ask-about-page'
import introFirstSession from './scripts/intro/first-session'
import outsideAgentReadTab from './scripts/outside-agent/read-tab'
import liveTestsRun from './scripts/live-tests/run'
import pageControlPointAndChange from './scripts/page-control/point-and-change'
import pluginsFirstPluginCard from './scripts/plugins/first-plugin-card'
import pluginsPanelTab from './scripts/plugins/panel-tab'
import pluginsPermissionCard from './scripts/plugins/permission-card'
import pluginsToolDirectVsCodemode from './scripts/plugins/tool-direct-vs-codemode'
import quickTerminalCommand from './scripts/quick-terminal/command'
import toolsCodeModeJob from './scripts/tools/code-mode-job'

const scripts = {
  'intro/first-session': introFirstSession,
  'getting-started/ask-about-page': gettingStartedAskAboutPage,
  'chat/send-and-queue': chatSendAndQueue,
  'page-control/point-and-change': pageControlPointAndChange,
  'approvals/allow-once': approvalsAllowOnce,
  'live-tests/run': liveTestsRun,
  'quick-terminal/command': quickTerminalCommand,
  'dev-server/build-errors': devServerBuildErrors,
  'plugins/first-plugin-card': pluginsFirstPluginCard,
  'plugins/tool-direct-vs-codemode': pluginsToolDirectVsCodemode,
  'plugins/permission-card': pluginsPermissionCard,
  'plugins/panel-tab': pluginsPanelTab,
  'approvals/permission-check': approvalsPermissionCheck,
  'tools/code-mode-job': toolsCodeModeJob,
  'outside-agent/read-tab': outsideAgentReadTab,
  'docs/ask': docsAsk,
} satisfies Record<string, PlaygroundScript>

export type PlaygroundScriptId = keyof typeof scripts

export const playgroundScripts: Readonly<Record<PlaygroundScriptId, PlaygroundScript>> = scripts

const playgroundPages = {
  'vite-react': {address: 'localhost:5173', name: 'Vite + React'},
} satisfies Record<string, {readonly address: string; readonly name: string}>

export type PlaygroundPage = keyof typeof playgroundPages

export const playgroundHosts: Readonly<Record<PlaygroundPage, {readonly address: string; readonly name: string}>> =
  playgroundPages

export function isPlaygroundScriptId(id: string): id is PlaygroundScriptId {
  return Object.hasOwn(scripts, id)
}

export function isPlaygroundPage(page: string): page is PlaygroundPage {
  return Object.hasOwn(playgroundPages, page)
}
