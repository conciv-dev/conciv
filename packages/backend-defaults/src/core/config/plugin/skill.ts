import type {EvlogError} from 'evlog'
import {Log} from '@internal/log/effect'
import {unit} from '@internal/log/server'
import * as SkillFile from './skill-file.js'
import * as SkillScan from './skill-scan.js'
import {AbsolutePath} from '@conciv/protocol/schema'
import {FSUtil} from '@conciv/backend-app-api/util/fs-util'
import * as Skill from '@conciv/backend-app-api/core/skill'
import * as Global from '@conciv/backend-app-api/util/global'
import {define} from '@conciv/backend-plugin-api/effect/plugin'
import * as Location from '@conciv/backend-app-api/core/location'
import {Effect, FiberMap, Path, PubSub, Semaphore, Stream} from 'effect'
import * as Watcher from '@conciv/backend-app-api/core/filesystem/watcher'

type Source = Skill.DirectorySource

export const Plugin = define({
  id: 'conciv.config.skill',
  effect: Effect.fn(function* (ctx) {
    const fs = yield* FSUtil.Service
    const path = yield* Path.Path
    const global = yield* Global.Service
    const location = yield* Location.Service
    const watcher = yield* Watcher.Service
    const loaded: {skills: Skill.Info[]} = {skills: []}
    const changes = yield* Effect.acquireRelease(PubSub.sliding<string>(1), PubSub.shutdown)
    const watches = yield* FiberMap.make<string>()
    const lock = Semaphore.makeUnsafe(1)

    const watch = Effect.fn('ConfigSkillPlugin.watch')(function* (directory: string, type: 'file' | 'directory') {
      const target = path.resolve(directory)
      const updates = yield* watcher.subscribe(
        type === 'directory' ? {path: target, type, ignore: SkillScan.ignore} : {path: target, type},
      )
      yield* FiberMap.run(
        watches,
        `${type}:${target}`,
        updates.pipe(Stream.runForEach((update) => PubSub.publish(changes, update.path).pipe(Effect.asVoid))),
        {onlyIfMissing: true, startImmediately: true},
      )
    })

    function firstMissing(target: string): Effect.Effect<string | undefined, EvlogError> {
      const parent = path.dirname(target)
      if (parent === target) return Effect.undefined
      return fs.isDir(parent).pipe(Effect.flatMap((exists) => (exists ? Effect.succeed(target) : firstMissing(parent))))
    }

    const watchDirectory: (directory: string) => Effect.Effect<string[]> = Effect.fn(
      'ConfigSkillPlugin.watchDirectory',
    )(function* (directory: string) {
      const target = path.resolve(directory)
      const resolved = yield* fs.realPath(directory).pipe(Effect.orElseSucceed(() => undefined))
      if (resolved) {
        yield* watch(resolved, 'directory')
        if (resolved !== target) yield* watch(target, 'file')
        return resolved === target ? [target] : [target, resolved]
      }
      const lookup = yield* Effect.result(firstMissing(target))
      if (lookup._tag === 'Failure') {
        yield* Log.error('Could not locate the skill watch directory', {target, cause: lookup.failure})
        return []
      }
      const missing = lookup.success
      if (missing) yield* watch(missing, 'file')
      if (
        yield* fs.realPath(directory).pipe(
          Effect.as(true),
          Effect.orElseSucceed(() => false),
        )
      ) {
        if (missing) yield* FiberMap.remove(watches, `file:${path.resolve(missing)}`)
        return yield* watchDirectory(directory)
      }
      return [target]
    })

    const sources = () => {
      const result: Source[] = []
      const add = (source: Source) => {
        if (result.some((item) => Skill.Source.equals(item, source))) return
        result.push(source)
      }
      const directories = [global.config, path.join(location.directory, 'conciv')]
      for (const directory of directories) {
        add(Skill.DirectorySource.make({type: 'directory', path: AbsolutePath.make(path.join(directory, 'skill'))}))
        add(Skill.DirectorySource.make({type: 'directory', path: AbsolutePath.make(path.join(directory, 'skills'))}))
      }
      return result
    }

    const load = Effect.fn('ConfigSkillPlugin.load')(function* (source: Source) {
      const directories = [source.path]
      const roots = (yield* Effect.forEach(directories, watchDirectory)).flat()
      const skills: Skill.Info[] = []
      for (const directory of directories) {
        for (const filepath of yield* SkillScan.scan(directory)) {
          const resolved = yield* fs.realPath(filepath).pipe(Effect.orElseSucceed(() => filepath))
          if (!roots.some((root) => FSUtil.contains(path, root, resolved))) yield* watch(resolved, 'file')
          const content = yield* fs.readFileStringSafe(filepath).pipe(Effect.orElseSucceed(() => undefined))
          if (!content) continue
          const parsed = SkillFile.parse(directory, filepath, content)
          if (parsed._tag === 'Skipped') {
            yield* Log.debug('skill file skipped', {
              filepath,
              reason: parsed.reason,
              ...(parsed.reason === 'frontmatter' ? {issue: parsed.issue} : {}),
            })
            continue
          }
          skills.push(parsed.skill)
        }
      }
      yield* Log.debug('skill source loaded', {
        source: Skill.Source.key(source),
        type: source.type,
        directories,
        skills: skills.map((skill) => skill.id),
      })
      return skills
    })

    const refresh = Effect.fn('ConfigSkillPlugin.refresh')(
      function* (file?: string) {
        yield* FiberMap.clear(watches)
        const skills = new Map<Skill.Id, Skill.Info>()
        const current = sources()
        for (const source of current) {
          for (const skill of yield* load(source)) skills.set(skill.id, skill)
        }
        loaded.skills = Array.from(skills.values())
        if (file) {
          yield* Log.info('skills rescanned', {
            file,
            sources: current.map(Skill.Source.key),
            skills: loaded.skills.map((skill) => skill.id),
          })
        }
      },
      (effect, ..._args: [file?: string]) => lock.withPermit(effect),
    )

    const updates = yield* PubSub.subscribe(changes)
    yield* Stream.fromSubscription(updates).pipe(
      Stream.debounce('100 millis'),
      Stream.runForEach((file) => refresh(file).pipe(Effect.andThen(ctx.skill.reload()), unit('skills.rescan'))),
      Effect.forkScoped({startImmediately: true}),
    )
    yield* refresh()
    yield* ctx.skill.transform((editor) => {
      for (const skill of loaded.skills) editor.add(skill)
    })
  }),
})
