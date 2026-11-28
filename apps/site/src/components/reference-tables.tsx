import {Fragment} from 'react'
import {TypeTable, type TypeNode} from 'fumadocs-ui/components/type-table'
import defaultMdxComponents from 'fumadocs-ui/mdx'
import commands from '@internal/reference/data/commands.json'
import harnessList from '@internal/reference/data/harnesses.json'
import {No, Yes} from './comparison-status'
import {ComparisonTable} from './comparison-table'

const Table = defaultMdxComponents.table

type Param = {kind?: string; label?: string; description?: string}

function readParam({kind, label, description}: Param): [string, TypeNode][] {
  return label === undefined ? [] : [[label, {type: kind, description}]]
}

export function CliCommands() {
  return commands.flatMap((command) => {
    const params = command.params.flatMap(readParam)
    if (!command.runs && params.length === 0) return []
    return [
      <section key={command.path}>
        <h3>
          <code>{command.path}</code>
        </h3>
        <p>{command.description}</p>
        {params.length > 0 && <TypeTable type={Object.fromEntries(params)} />}
      </section>,
    ]
  })
}

const CAPABILITY_LABELS = [
  ['transcriptHistory', 'Its sessions in the session list'],
  ['slashCommands', '/ commands from the CLI'],
  ['imageInput', 'Image attachments'],
  ['permissionGate', 'Permission cards'],
  ['compaction', 'Its own /compact'],
] as const

type Harness = (typeof harnessList)[number]

function writeCapability(value: string | boolean) {
  return value === false || value === 'none' ? <No /> : <Yes />
}

function readModels(harness: Harness): readonly string[] {
  return 'models' in harness && Array.isArray(harness.models) ? harness.models : []
}

function writeModels(harness: Harness) {
  return readModels(harness).length > 0 ? 'its own list' : 'read from the CLI'
}

function writeOtherCli(harness: Harness) {
  if (harness.bin === harness.id) return []
  return [
    <Fragment key={harness.id}>
      , except {harness.name}, which runs <code>{harness.bin}</code>
    </Fragment>,
  ]
}

function writeModelList(harness: Harness) {
  const models = readModels(harness)
  if (models.length === 0) return []
  return [
    <p key={harness.id}>
      {harness.name} lists{' '}
      {models.map((model, index) => (
        <Fragment key={model}>
          {index === 0 ? '' : index === models.length - 1 ? ' and ' : ', '}
          <span className="whitespace-nowrap">{model}</span>
        </Fragment>
      ))}
      .
    </p>,
  ]
}

export function HarnessTable() {
  return (
    <>
      <ComparisonTable>
        <Table className="[&_:is(th,td):not(:first-child)]:text-center">
          <thead>
            <tr>
              <th />
              {harnessList.map((harness) => (
                <th key={harness.id}>
                  <span className="flex flex-col items-center gap-1.5">
                    {harness.name}
                    <code className="font-normal">{harness.id}</code>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Models in the menu</td>
              {harnessList.map((harness) => (
                <td key={harness.id}>{writeModels(harness)}</td>
              ))}
            </tr>
            {CAPABILITY_LABELS.map(([key, label]) => (
              <tr key={key}>
                <td>{label}</td>
                {harnessList.map((harness) => (
                  <td key={harness.id}>{writeCapability(harness.capabilities[key])}</td>
                ))}
              </tr>
            ))}
            <tr>
              <td>Terminal tab</td>
              {harnessList.map((harness) => (
                <td key={harness.id}>{writeCapability(harness.terminal)}</td>
              ))}
            </tr>
          </tbody>
        </Table>
      </ComparisonTable>
      <p>
        The second line of each heading is its <code>harness</code> value. Each one runs the CLI of the same name
        {harnessList.flatMap(writeOtherCli)}.
      </p>
      {harnessList.flatMap(writeModelList)}
    </>
  )
}
