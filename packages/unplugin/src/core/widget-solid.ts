import {log} from 'evlog'
import {access, realpath} from 'node:fs/promises'
import {dirname, join} from 'node:path'
import {readPackageJSON} from 'pkg-types'
import {createIdResolver, type Environment, type ResolvedConfig} from 'vite'

const WIDGET_SOLID_IDS = ['solid-js', 'solid-js/web', 'solid-js/store']

export async function findPackageManifest(name: string, dir: string): Promise<string | null> {
  const path = join(dir, 'node_modules', name, 'package.json')
  const found = await access(path).then(
    () => true,
    () => false,
  )
  if (found) return path
  const parent = dirname(dir)
  return parent === dir ? null : findPackageManifest(name, parent)
}

type SolidPackage = {dir: string; version: string | undefined}

async function readSolidPackage(from: string): Promise<SolidPackage | null> {
  const manifest = await findPackageManifest('solid-js', from)
  if (manifest === null) return null
  const {version} = await readPackageJSON(manifest)
  return {dir: await realpath(dirname(manifest)), version}
}

function readMajor(version: string | undefined): number | undefined {
  const major = Number.parseInt(version ?? '', 10)
  return Number.isNaN(major) ? undefined : major
}

async function readWidgetSolidPackage(root: string): Promise<SolidPackage | null> {
  const manifest = await findPackageManifest('@conciv/app', root)
  return manifest === null ? null : readSolidPackage(join(dirname(manifest), 'dist'))
}

export type WidgetSolidResolver = {
  resolveId: (environment: Environment, id: string, importer: string | undefined) => Promise<string | null>
}

export async function makeWidgetSolidResolver(config: ResolvedConfig): Promise<WidgetSolidResolver | null> {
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
  const widget = await readWidgetSolidPackage(config.root)
  if (widget === null || widget.dir === host.dir) {
    log.warn({
      message:
        "the host's solid-js is on another major line and the widget has no copy of its own beside its bundle, so the widget loads the host's solid and may not mount",
      action: 'unplugin',
      hostSolid: host.version,
    })
    return null
  }
  log.info({
    message:
      "the host's solid-js is on another major line, so the widget's own files resolve solid to the copy beside its bundle instead of sharing the host's",
    action: 'unplugin',
    hostSolid: host.version,
    widgetSolid: widget.version,
  })
  const resolveWithoutDedupe = createIdResolver(config, {dedupe: []})
  return {
    async resolveId(environment, id, importer) {
      if (importer === undefined || !WIDGET_SOLID_IDS.includes(id)) return null
      const importerSolid = await readSolidPackage(dirname(importer))
      if (importerSolid === null || importerSolid.dir !== widget.dir) return null
      return (await resolveWithoutDedupe(environment, id, importer)) ?? null
    },
  }
}
