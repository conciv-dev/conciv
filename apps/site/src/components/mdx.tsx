import {cn} from 'cn'
import {Mermaid} from './mermaid'
import {DocsVideo} from './docs-video'
import {DocsImage} from './docs-image'
import {Playground} from './playground'
import type {ComponentProps} from 'react'
import type {MDXComponents} from 'mdx/types'
import * as Twoslash from 'fumadocs-twoslash/ui'
import defaultMdxComponents from 'fumadocs-ui/mdx'
import {No, Partly, Yes} from './comparison-status'
import {InstallSteps} from './landing/install-steps'
import {CodeModeJobDemo} from './code-mode-job-demo'
import {Tab, Tabs} from 'fumadocs-ui/components/tabs'
import {OutsideAgentDemo} from './outside-agent-demo'
import {Step, Steps} from 'fumadocs-ui/components/steps'
import {TypeTable} from 'fumadocs-ui/components/type-table'
import {ImageZoom} from 'fumadocs-ui/components/image-zoom'
import {PermissionCheckDemo} from './permission-check-demo'
import {CliCommands, HarnessTable} from './reference-tables'
import * as FilesComponents from 'fumadocs-ui/components/files'
import {AgentPrompt, Prompt, SetupPrompt} from './setup-prompt'
import {ConfigOptions, TestRunnerOptions} from './config-options'
import {CodeBlockPre, PopupContent, PopupTrigger} from './docs-code'
import {Accordion, Accordions} from 'fumadocs-ui/components/accordion'
import {Callout as FumadocsCallout} from 'fumadocs-ui/components/callout'
import {
  ComparisonTable,
  DocsCode,
  DocsLink,
  DocsTable,
  DocsTableCell,
  DocsTableHeader,
  DocsTableRow,
} from './comparison-table'

function Callout({className, ...props}: ComponentProps<typeof FumadocsCallout>) {
  return <FumadocsCallout {...props} className={cn('border-callout/40 bg-callout/8', className)} />
}

function getMDXComponents(components?: MDXComponents) {
  return {
    ...defaultMdxComponents,
    Tabs,
    Callout,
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
    Step,
    Steps,
    TypeTable,
    Accordion,
    Accordions,
    ImageZoom,
    Mermaid,
    Playground,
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
    DocsVideo,
    DocsImage,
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
