import defaultMdxComponents from 'fumadocs-ui/mdx'
import * as FilesComponents from 'fumadocs-ui/components/files'
import * as Twoslash from 'fumadocs-twoslash/ui'
import {Step, Steps} from 'fumadocs-ui/components/steps'
import {TypeTable} from 'fumadocs-ui/components/type-table'
import {Accordion, Accordions} from 'fumadocs-ui/components/accordion'
import {ImageZoom} from 'fumadocs-ui/components/image-zoom'
import {Callout} from './fumadocs/callout'
import {Tab, Tabs} from './fumadocs/tabs'
import {CodeBlockTab, CodeBlockTabs, CodeBlockTabsList, CodeBlockTabsTrigger} from './fumadocs/codeblock'
import {CodeBlockPre, PopupContent, PopupTrigger} from './docs-code'
import {Mermaid} from './mermaid'
import {Playground} from './playground'
import {InlinePlayground} from './inline-playground'
import {ConfigOptions, TestRunnerOptions} from './config-options'
import {CliCommands, HarnessTable} from './reference-tables'
import {AgentPrompt, Prompt, SetupPrompt} from './setup-prompt'
import {No, Partly, Yes} from './comparison-status'
import {
  ComparisonTable,
  DocsCode,
  DocsLink,
  DocsTable,
  DocsTableCell,
  DocsTableHeader,
  DocsTableRow,
} from './comparison-table'
import {InstallSteps} from './landing/install-steps'
import {OutsideAgentVideo} from './outside-agent-video'
import {PermissionCheckDemo} from './permission-check-demo'
import {CodeModeJobDemo} from './code-mode-job-demo'
import {OutsideAgentDemo} from './outside-agent-demo'
import type {MDXComponents} from 'mdx/types'

function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    Tabs,
    Tab,
    ...FilesComponents,
    ...Twoslash,
    PopupContent,
    PopupTrigger,
    pre: CodeBlockPre,
    table: DocsTable,
    tr: DocsTableRow,
    th: DocsTableHeader,
    td: DocsTableCell,
    a: DocsLink,
    code: DocsCode,
    CodeBlockTabs,
    CodeBlockTabsList,
    CodeBlockTabsTrigger,
    CodeBlockTab,
    Callout,
    Step,
    Steps,
    TypeTable,
    Accordion,
    Accordions,
    ImageZoom,
    Mermaid,
    Playground,
    InlinePlayground,
    ConfigOptions,
    TestRunnerOptions,
    CliCommands,
    HarnessTable,
    SetupPrompt,
    Prompt,
    PermissionCheckDemo,
    CodeModeJobDemo,
    OutsideAgentDemo,
    AgentPrompt,
    InstallSteps,
    OutsideAgentVideo,
    ComparisonTable,
    Yes,
    Partly,
    No,
    ...components,
  } satisfies MDXComponents
}

export const useMDXComponents = getMDXComponents

declare global {
  type MDXProvidedComponents = ReturnType<typeof getMDXComponents>
}
