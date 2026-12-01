import {readFile, readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {z} from 'zod'
import {OverlayFileSchema, PilotFileSchema, SiteKindSchema, type SiteSpec} from './model.js'

const FIXTURES = fileURLToPath(new URL('../../fixtures/s02/', import.meta.url))
const ROSTER = fileURLToPath(new URL('../../spikes/_roster/sites-v1.json', import.meta.url))

const OVERLAYS_DIR = join(FIXTURES, 'overlays')
export const PILOT_DIR = join(FIXTURES, 'pilot')

const RosterSchema = z.object({
  sites: z.array(
    z.object({
      siteKey: z.string(),
      url: z.url(),
      kind: SiteKindSchema,
      usedBy: z.array(z.string()),
    }),
  ),
})

async function readJson(file: string): Promise<unknown> {
  return JSON.parse(await readFile(file, 'utf8'))
}

export async function readOverlayFiles(dir: string = OVERLAYS_DIR): Promise<z.infer<typeof OverlayFileSchema>[]> {
  const names = (await readdir(dir)).filter((name) => name.endsWith('.json')).toSorted()
  return Promise.all(names.map(async (name) => OverlayFileSchema.parse(await readJson(join(dir, name)))))
}

export async function loadRosterSites(
  rosterFile: string = ROSTER,
  overlaysDir: string = OVERLAYS_DIR,
): Promise<SiteSpec[]> {
  const roster = RosterSchema.parse(await readJson(rosterFile))
  const files = await readOverlayFiles(overlaysDir)
  return roster.sites
    .filter((site) => site.usedBy.includes('S-02'))
    .map((site) => {
      const file = files.find((entry) => entry.siteKey === site.siteKey)
      if (file === undefined) throw new Error(`no overlay file for the S-02 site ${site.siteKey}`)
      return {
        siteKey: site.siteKey,
        kind: site.kind,
        overlayKind: file.overlayKind,
        url: site.url,
        overlay: file.overlay,
        navigation: file.navigation,
        verifiedAgainstLiveSite: file.verifiedAgainstLiveSite,
      }
    })
}

export async function loadPilotSites(pilotDir: string = PILOT_DIR): Promise<SiteSpec[]> {
  const pilot = PilotFileSchema.parse(await readJson(join(pilotDir, 'sites.json')))
  return pilot.sites
}

function readHost(url: string): string {
  return new URL(url).hostname
}

export function matchPatternFor(url: string): string {
  return `*://${readHost(url)}/*`
}

export function hostPermissionFor(url: string): string {
  const parsed = new URL(url)
  return `${parsed.protocol}//${parsed.hostname}/*`
}
