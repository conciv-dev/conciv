import {type JSX, Show} from 'solid-js'
import FilePen from 'lucide-solid/icons/file-pen'
import type {ToolCardEntry} from '@conciv/ui-kit-chat/tools'
import {DiffBlock, ToolCard} from '@conciv/ui-kit-chat/tools'
import type {ToolCardProps} from '@conciv/types/tool-view-types'
import {FileEdit, useFileEdit} from '../../primitives/tools/file-edit.js'

function Icon(): JSX.Element {
  return <FilePen />
}

function Body(): JSX.Element {
  const edit = useFileEdit()
  return (
    <ToolCard
      Icon={Icon}
      title={edit.name() ? `${edit.verb()} ${edit.name()}` : `${edit.verb()} a file`}
      part={edit.part()}
      result={edit.result()}
      meta={edit.meta()}
    >
      <Show when={edit.diff()} fallback={<span class="color-faint">no diff</span>}>
        {(diff) => (
          <DiffBlock size="sm" file={{name: edit.path() ?? 'file', before: diff().oldText, after: diff().newText}} />
        )}
      </Show>
    </ToolCard>
  )
}

export function FileEditCard(props: ToolCardProps): JSX.Element {
  return (
    <FileEdit.Root part={props.part} result={props.result}>
      <Body />
    </FileEdit.Root>
  )
}

export const fileEditTool: ToolCardEntry = {
  names: ['Edit', 'MultiEdit', 'Write'],
  render: FileEditCard,
  hasEmbeddedBody: () => true,
}
