import {
  Panel,
  ToolRegistry,
  type PanelProps,
  type PanelTab,
  type Plugin,
  type ToolProps,
} from '@conciv/frontend-plugin-api'
import {reactRender} from '@conciv/react'
import {z} from 'zod'

const Manifest = z.object({name: z.string(), version: z.string()})

function readManifest(output: string | undefined) {
  try {
    return Manifest.safeParse(JSON.parse(output ?? '')).data
  } catch {
    return undefined
  }
}

function ProjectVersionCard(props: ToolProps) {
  const manifest = readManifest(props.output)
  if (manifest) return <p>{`${manifest.name} ${manifest.version}`}</p>
  return <p>{props.output === undefined ? 'Reading package.json' : 'No version to show'}</p>
}

export const projectVersion: Plugin.Setup = (ctx) => {
  ctx.add(ToolRegistry, {name: 'project_version', render: reactRender(ProjectVersionCard)})
}

const shelfTab: PanelTab = {id: 'shelf', title: 'Shelf', pinned: true}

function ShelfPanel(props: PanelProps) {
  return <p>Plants in {props.session.directory}</p>
}

export const shelf: Plugin.Setup = (ctx) => {
  ctx.add(Panel, {id: 'shelf', region: 'pane', list: () => [shelfTab], render: reactRender(ShelfPanel)})
}
