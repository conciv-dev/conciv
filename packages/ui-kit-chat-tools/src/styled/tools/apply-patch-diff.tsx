import {type JSX} from 'solid-js'
import FileDiff from 'lucide-solid/icons/file-diff'
import {type FileDiffOptions} from '@conciv/solid-diffs'
import type {ToolCardProps} from '@conciv/types/tool-view-types'
import type {ToolCardEntry} from '@conciv/ui-kit-chat/tools'
import {ApplyPatch, useApplyPatch} from '../../primitives/tools/apply-patch.js'
import {parseClaudePatchBlocks, readPatchText, type ApplyPatchInfo} from '../../primitives/tools/apply-patch-text.js'
import {diffBlockClass, FILE_HEADER_CSS, ToolCard} from '@conciv/ui-kit-chat/tools'
import {codeTheme} from '@conciv/ui-kit-chat/theme/code-theme'

function diffOptions(disableFileHeader = false): FileDiffOptions<undefined, undefined> {
  return {
    theme: codeTheme(),
    themeType: 'system',
    diffStyle: 'unified',
    overflow: 'wrap',
    disableFileHeader,
    unsafeCSS: FILE_HEADER_CSS,
  }
}

function Icon(): JSX.Element {
  return <FileDiff size={14} aria-hidden="true" />
}

function title(name: string, fileLabel: string): string {
  return fileLabel ? `${name} ${fileLabel}` : name
}

function counts(info: ApplyPatchInfo): string | undefined {
  const parts = [
    {count: info.added, label: `+${info.added}`},
    {count: info.removed, label: `−${info.removed}`},
  ]
    .filter((entry) => entry.count > 0)
    .map((entry) => entry.label)
  return parts.length > 0 ? parts.join(' ') : undefined
}

function Body(): JSX.Element {
  const patch = useApplyPatch()
  return (
    <div class="flex flex-col gap-1.5" data-code-surface="">
      <ApplyPatch.Diffs class={diffBlockClass('sm')} options={diffOptions(patch.blocks().length === 1)} />
    </div>
  )
}

function CardBody(props: ToolCardProps): JSX.Element {
  const patch = useApplyPatch()
  return (
    <ToolCard
      Icon={Icon}
      title={title(patch.name(), patch.fileLabel())}
      meta={counts(patch.info())}
      part={props.part}
      result={props.result}
    >
      <Body />
    </ToolCard>
  )
}

export function ApplyPatchDiff(props: ToolCardProps): JSX.Element {
  return (
    <ApplyPatch.Root part={props.part} result={props.result}>
      <CardBody {...props} />
    </ApplyPatch.Root>
  )
}

export const applyPatchTool: ToolCardEntry = {
  names: ['apply_patch'],
  render: ApplyPatchDiff,
  hasEmbeddedBody: (part) => parseClaudePatchBlocks(readPatchText(part)).length > 0,
}
