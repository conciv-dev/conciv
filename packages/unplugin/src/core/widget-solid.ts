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
  const resolveWithoutDedupe = createIdResolver(config, {dedupe: []})
  const announced = new Set<string>()
  const solidless = new Set<string>()
  return {
    async resolveId(environment, id, importer) {
      if (importer === undefined || !WIDGET_SOLID_IDS.includes(id)) return null
      const from = dirname(importer)
      const importerSolid = await readSolidPackage(from)
      if (importerSolid === null) {
        if (!solidless.has(from)) {
          solidless.add(from)
          log.warn({
            message:
              "the host's solid-js is on another major line and this importer has no solid of its own, so it loads the host's solid and may not mount",
            action: 'unplugin',
            importer,
            hostSolid: host.version,
          })
        }
        return null
      }
      if (readMajor(importerSolid.version) !== 1) return null
      if (!announced.has(importerSolid.dir)) {
        announced.add(importerSolid.dir)
        log.info({
          message:
            "the host's solid-js is on another major line, so the widget's own files resolve solid to the copy beside them instead of sharing the host's",
          action: 'unplugin',
          hostSolid: host.version,
          widgetSolid: importerSolid.version,
        })
      }
      return (await resolveWithoutDedupe(environment, id, importer)) ?? null
    },
  }
}
