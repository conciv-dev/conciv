import {
  ArrowLeftRight,
  BookOpen,
  FlaskConical,
  PanelRight,
  Puzzle,
  Settings,
  Share2,
  ShieldCheck,
  TextCursorInput,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

const DOCS = 'https://conciv.dev/docs'

const SKILL =
  'If the project has the conciv-develop skill (conciv init installs it with the @conciv/skills docs pack), load it too.'
const INSTALL = 'Install only the packages the page lists, with the package manager this project uses.'
const FRAMEWORK =
  'Write the browser part in the UI framework my app uses. For React or Preact, put it in my app with @conciv/react or @conciv/preact and give it to <ConcivWidget>, as the page shows. For anything else, use Solid in the plugin folder and build it as the page shows.'
const ASK = 'If I did not say what it should do, ask me before you write code.'
const REPORT = 'When you are done, tell me what you changed and how to see it.'
const TOOLS_CHECK = 'Check that the engine sees it: run `npx @conciv/cli tools --help` while the dev server runs.'

export type AgentPromptSpec = {
  readonly title: string
  readonly icon: LucideIcon
  readonly slug: string
  readonly goal: readonly string[]
  readonly check: readonly string[]
}

export const firstPluginPrompt: AgentPromptSpec = {
  title: 'Build your first plugin',
  icon: Puzzle,
  slug: 'plugins/first-plugin',
  goal: [
    'Add a plugin folder, conciv/plugins/project-version. Its server.ts adds a project_version tool that reads my package.json and returns its name and version.',
    'Add a browser card that shows the name and version for each project_version call.',
    FRAMEWORK,
  ],
  check: [
    `${TOOLS_CHECK} project_version must be listed.`,
    'Tell me to ask the conciv chat "What version is this project?" and to look for the card.',
  ],
}

export const toolPrompt: AgentPromptSpec = {
  title: 'Add a tool to your plugin',
  icon: Wrench,
  slug: 'plugins/guides/tool',
  goal: [
    'Add a tool to my plugin in conciv/plugins.',
    ASK,
    'Give it a zod input, and fail with a clear message when it cannot do its job, as the page shows.',
  ],
  check: [`${TOOLS_CHECK} The new tool must be listed.`],
}

export const panelPrompt: AgentPromptSpec = {
  title: 'Add a tab to the panel',
  icon: PanelRight,
  slug: 'plugins/guides/panel',
  goal: ['Add a tab to the conciv panel from my plugin.', ASK, FRAMEWORK],
  check: ['Tell me to open the conciv panel and look for the tab.'],
}

export const slotPillPrompt: AgentPromptSpec = {
  title: 'Add a slot or a pill',
  icon: TextCursorInput,
  slug: 'plugins/guides/slot-pill',
  goal: ['Add a slot in the conciv panel, or a pill above the composer, from my plugin.', ASK, FRAMEWORK],
  check: ['Tell me where to look for it in the conciv panel.'],
}

export const settingsPrompt: AgentPromptSpec = {
  title: 'Give your plugin settings',
  icon: Settings,
  slug: 'plugins/guides/settings',
  goal: [
    'Give my plugin options from the conciv config, or a setting in the widget settings, as the page shows.',
    ASK,
    FRAMEWORK,
  ],
  check: ['Tell me where the option goes in my config, or where the setting shows in the widget settings.'],
}

export const rpcPrompt: AgentPromptSpec = {
  title: 'Share an RPC method',
  icon: ArrowLeftRight,
  slug: 'plugins/guides/rpc',
  goal: [
    "Share an RPC method between my plugin's engine part and its browser part: the contract in rpc.ts, the method in server.ts, and the call in the browser part.",
    ASK,
    FRAMEWORK,
  ],
  check: [
    'While the dev server runs, call the method with `npx @conciv/cli plugin call <plugin> <method> --data <json>` and show me the output.',
  ],
}

export const permissionPrompt: AgentPromptSpec = {
  title: 'Ask before a tool acts',
  icon: ShieldCheck,
  slug: 'plugins/guides/permission',
  goal: [
    "Make one of my plugin's tools ask me before it acts: call ctx.permission.assert at the start of the tool, as the page shows.",
    'Ask me which tool, if I did not say.',
  ],
  check: ['Tell me to ask the conciv chat to use that tool, and to look for the permission card before it acts.'],
}

export const skillPrompt: AgentPromptSpec = {
  title: 'Add a skill to your plugin',
  icon: BookOpen,
  slug: 'plugins/guides/skill',
  goal: [
    'Add a skill to my plugin: a SKILL.md in the plugin folder that says when and how to use its tools, added in ctx.skill.transform, as the page shows.',
    ASK,
  ],
  check: ['Tell me to ask the conciv chat a question that needs the skill, and to check that the agent loads it.'],
}

export const testingPrompt: AgentPromptSpec = {
  title: 'Test your plugin',
  icon: FlaskConical,
  slug: 'plugins/guides/testing',
  goal: [
    'Write a test for my plugin with @conciv/backend-test-utils: start a real engine with the plugin, and call its tool.',
  ],
  check: ['Run the test with `npx vitest run <the test file>` and show me the result.'],
}

export const sharePluginPrompt: AgentPromptSpec = {
  title: 'Share a plugin',
  icon: Share2,
  slug: 'recipes/share-a-plugin-across-projects',
  goal: [
    'Move my plugin out of conciv/plugins so several projects can use it: a shared folder listed in the plugins option of conciv(), or a package, as the page shows.',
    'Ask me which one, and which projects use it, before you move anything.',
  ],
  check: [`${TOOLS_CHECK} The plugin's tools must still be listed in each project.`],
}

export function writeAgentPrompt(prompt: AgentPromptSpec): string {
  const steps = [
    `Read ${DOCS}/${prompt.slug}.md and follow it. It is the source of truth for the API.`,
    SKILL,
    ...prompt.goal,
    INSTALL,
    ...prompt.check,
    REPORT,
  ]
  return [
    'Build this in my project with conciv. conciv is a dev-only AI agent widget, and it already runs in my app.',
    '',
    ...steps.map((step, index) => `${index + 1}. ${step}`),
  ].join('\n')
}
