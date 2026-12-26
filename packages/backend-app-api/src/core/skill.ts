import {FSUtil} from '../util/fs-util.js'
import {Context, Effect, Layer, Path, Types} from 'effect'
import * as Skill from '@conciv/protocol/schema/skill'
import * as Bus from './bus.js'
import * as Permission from './permission.js'
import * as State from './state.js'

export const DirectorySource = Skill.DirectorySource
export type DirectorySource = Skill.DirectorySource

export const UrlSource = Skill.UrlSource
export type UrlSource = Skill.UrlSource

export const EmbeddedSource = Skill.EmbeddedSource
export type EmbeddedSource = Skill.EmbeddedSource

export const Source = Skill.Source
export type Source = Skill.Source

export const Info = Skill.Info
export type Info = Skill.Info
export const Id = Skill.Id
export type Id = Skill.Id
export const Name = Skill.Name
export type Name = Skill.Name

export {Event} from '@conciv/protocol/schema/skill'

export const available = (skills: ReadonlyArray<Info>, permissions: Permission.Ruleset) =>
  skills.filter((skill) => Permission.evaluate('skill', skill.id, permissions).effect !== 'deny')

export const uri = (id: string, file?: string) => (file ? `skill://${id}/${file}` : `skill://${id}`)

export const isUri = (value: string) => value.startsWith('skill://')

export const toModelOutput = (skill: Info, directory: string, files: ReadonlyArray<string>) =>
  [
    `<skill_content name="${skill.name}">`,
    `# Skill: ${skill.name}`,
    '',
    skill.content.trim(),
    '',
    `Base directory for this skill: ${directory}`,
    'Relative paths in this skill (e.g., scripts/, reference/) are relative to this base directory.',
    'Note: file list is sampled.',
    '',
    '<skill_files>',
    ...files.map((file) => `<file>${file}</file>`),
    '</skill_files>',
    '</skill_content>',
  ].join('\n')

export const prepare = Effect.fn('Skill.prepare')(function* (
  fs: FSUtil.Interface,
  path: Path.Path,
  skill: Info,
  virtualFiles?: ReadonlyMap<string, string>,
) {
  if (isUri(skill.path)) {
    const directory = uri(skill.id)
    const files = Array.from(virtualFiles?.keys() ?? [])
      .filter((file) => file !== 'SKILL.md')
      .toSorted()
      .slice(0, 10)
      .map((file) => uri(skill.id, file))
    return {
      directory,
      output: toModelOutput(skill, directory, files),
    }
  }
  const directory = path.dirname(skill.path)
  if (path.basename(skill.path) !== 'SKILL.md') return {directory, output: toModelOutput(skill, directory, [])}
  const listed = yield* fs.glob('**/*', {root: directory, exclude: FSUtil.ignoreGlobs, dot: true})
  const files: string[] = []
  for (const file of listed.toSorted()) {
    if (path.basename(file) === 'SKILL.md') continue
    const candidate = path.join(directory, file)
    if (yield* fs.isFile(candidate)) files.push(candidate)
    if (files.length === 10) break
  }
  return {
    directory,
    output: toModelOutput(skill, directory, files),
  }
})

export type Data = {
  skills: Map<Id, Types.DeepMutable<Info>>
  files: Map<Id, ReadonlyMap<string, string>>
}

export type Editor = {
  list: () => readonly Types.DeepMutable<Info>[]
  get: (id: string) => Types.DeepMutable<Info> | undefined
  add: (skill: Info, files?: Readonly<Record<string, string>>) => void
  update: (id: string, update: (skill: Types.DeepMutable<Info>) => void) => void
  remove: (id: string) => void
}

export interface Interface extends State.Transformable<Editor> {
  readonly get: (id: Id) => Effect.Effect<Info | undefined>
  readonly files: (id: Id) => Effect.Effect<ReadonlyMap<string, string> | undefined>
  readonly list: () => Effect.Effect<Info[]>
}

export const Service = Context.Service<Interface>('@conciv/Skill')

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const bus = yield* Bus.Service

    const state = State.create<Data, Editor>({
      name: 'skill',
      initial: () => ({skills: new Map(), files: new Map()}),
      editor: (editor) => ({
        list: () => Array.from(editor.skills.values()),
        get: (id) => editor.skills.get(Id.make(id)),
        add: (skill, files) => {
          editor.skills.set(skill.id, {...skill})
          const entries = files
            ? Object.entries(files)
                .filter(([file]) => file !== 'SKILL.md')
                .toSorted(([a], [b]) => a.localeCompare(b))
            : []
          if (entries.length === 0) {
            editor.files.delete(skill.id)
            return
          }
          editor.files.set(skill.id, new Map(entries))
        },
        update: (id, update) => {
          const key = Id.make(id)
          const current = editor.skills.get(key)
          if (!current) return
          update(current)
          current.id = key
        },
        remove: (id) => {
          const key = Id.make(id)
          editor.skills.delete(key)
          editor.files.delete(key)
        },
      }),
      notify: State.changes(
        (data) => [
          Array.from(data.skills.values()),
          Array.from(data.files, ([id, entries]) => [id, Array.from(entries)]),
        ],
        () => bus.publish(Skill.Event.Updated, {}).pipe(Effect.asVoid),
      ),
    })

    return Service.of({
      transform: state.transform,
      reload: state.reload,
      get: Effect.fn('Skill.get')(function* (id) {
        return state.get().skills.get(id)
      }),
      files: Effect.fn('Skill.files')(function* (id) {
        const current = state.get()
        return current.skills.has(id) ? current.files.get(id) : undefined
      }),
      list: Effect.fn('Skill.list')(function* () {
        return Array.from(state.get().skills.values())
      }),
    })
  }),
)
