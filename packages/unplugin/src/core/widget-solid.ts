import {log} from 'evlog'
import {readPackageJSON} from 'pkg-types'
import {access, realpath} from 'node:fs/promises'
import {dirname, isAbsolute, join, sep} from 'node:path'
import {createIdResolver, type Environment, type ResolvedConfig} from 'vite'

const SOLID_CORE = 'solid-js'
const SOLID_ONE_SUBPATHS = ['solid-js/web', 'solid-js/store']

async function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false,
  )
}

export async function findPackageManifest(name: string, dir: string): Promise<string | null> {
  const path = join(dir, 'node_modules', name, 'package.json')
  if (await exists(path)) return path
  const parent = dirname(dir)
  return parent === dir ? null : findPackageManifest(name, parent)
}

export async function standaloneWidgetEntry(entry: string): Promise<string> {
  const standalone = isAbsolute(entry) ? join(dirname(entry), 'standalone', 'mount.js') : null
  if (standalone !== null && (await exists(standalone))) return standalone
  log.warn({
    message:
      "the widget bundle that carries its own solid is not beside the widget's entry, so the widget keeps sharing the host's solid and may not mount",
    action: 'unplugin',
    entry,
    standalone,
  })
  return entry
}

async function realOrGiven(path: string): Promise<string> {
  return realpath(path).then(
    (real) => real,
    () => path,
  )
}

type SolidPackage = {dir: string; version: string | undefined}

async function readSolidPackage(from: string): Promise<SolidPackage | null> {
  const manifest = await findPackageManifest(SOLID_CORE, from)
  if (manifest === null) return null
  const {version} = await readPackageJSON(manifest)
  return {dir: await realOrGiven(dirname(manifest)), version}
}

function readMajor(version: string | undefined): number | undefined {
  const major = Number.parseInt(version ?? '', 10)
  return Number.isNaN(major) ? undefined : major
}

function isInside(path: string, folder: string): boolean {
  return path === folder || path.startsWith(folder + sep)
}

function sayOnce(said: Set<string>, key: string, line: () => void): void {
  if (said.has(key)) return
  said.add(key)
  line()
}

export type WidgetSolidResolver = {
  resolveId: (environment: Environment, id: string, importer: string | undefined) => Promise<string | null>
}

export async function makeWidgetSolidResolver(
  config: ResolvedConfig,
  widgetEntry: string | undefined,
): Promise<WidgetSolidResolver | null> {
  const host = await readSolidPackage(config.root)
  if (host === null) return null
  const hostMajor = readMajor(host.version)
  if (hostMajor === undefined) {
    log.warn({
      message: "the host's solid-js carries no readable version, so the widget shares it as it does on a 1.x host",
      action: 'unplugin',
      hostSolid: host.version,
    })
    return null
  }
  if (hostMajor === 1) return null
  const widget = widgetEntry === undefined ? null : await readSolidPackage(dirname(widgetEntry))
  const widgetAnchor = widget !== null && readMajor(widget.version) === 1 ? widgetEntry : undefined
  const prebundles = await realOrGiven(config.cacheDir)
  const resolveWithoutDedupe = createIdResolver(config, {dedupe: []})
  const said = new Set<string>()
  const announce = (solid: SolidPackage): void =>
    sayOnce(said, `widget:${solid.dir}`, () =>
      log.info({
        message:
          "the host's solid-js is on another major line, so the widget's own files resolve solid to the copy beside them instead of sharing the host's",
        action: 'unplugin',
        hostSolid: host.version,
        widgetSolid: solid.version,
      }),
    )
  if (widget !== null && widgetAnchor !== undefined) announce(widget)

  const fromPrebundle = async (environment: Environment, id: string, importer: string): Promise<string | null> => {
    if (id !== SOLID_CORE)
      return widgetAnchor === undefined ? null : ((await resolveWithoutDedupe(environment, id, widgetAnchor)) ?? null)
    sayOnce(said, `prebundled:${prebundles}`, () =>
      log.warn({
        message:
          "a file in the host's prebundled dependencies asks for solid itself, and there its own solid cannot be told from the host's, so it keeps the host's solid and widget code among those files may not mount",
        action: 'unplugin',
        importer,
        hostSolid: host.version,
      }),
    )
    return null
  }

  const fromImporter = async (
    environment: Environment,
    id: string,
    importer: string,
    from: string,
  ): Promise<string | null> => {
    const importerSolid = await readSolidPackage(from)
    if (importerSolid === null) {
      sayOnce(said, `solidless:${from}`, () =>
        log.warn({
          message:
            "the host's solid-js is on another major line and this importer has no solid of its own, so it loads the host's solid and may not mount",
          action: 'unplugin',
          importer,
          hostSolid: host.version,
        }),
      )
      return null
    }
    if (readMajor(importerSolid.version) !== 1) return null
    announce(importerSolid)
    return (await resolveWithoutDedupe(environment, id, importer)) ?? null
  }

  return {
    async resolveId(environment, id, importer) {
      if (importer === undefined) return null
      if (id !== SOLID_CORE && !SOLID_ONE_SUBPATHS.includes(id)) return null
      const from = await realOrGiven(dirname(importer))
      return isInside(from, prebundles)
        ? fromPrebundle(environment, id, importer)
        : fromImporter(environment, id, importer, from)
    },
  }
}
