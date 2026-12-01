import {existsSync} from 'node:fs'
import {copyFile, mkdir, readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {CaptureSchema, type Capture} from '@conciv/grab/capture'
import type {CaptureProvider} from '@internal/plugin-variant'
import {CAPTURE_FILE, CAPTURES_DIR, STORED_PAGE_FILE} from './layout.js'

async function readSiteCapture(capturesDir: string | undefined, siteKey: string): Promise<Capture | undefined> {
  if (capturesDir === undefined) return undefined
  const path = join(capturesDir, siteKey, CAPTURE_FILE)
  if (!existsSync(path)) return undefined
  return CaptureSchema.parse(JSON.parse(await readFile(path, 'utf8')))
}

export function siteCaptureProvider(capturesDir: string | undefined, currentSite: () => string): CaptureProvider {
  return () => readSiteCapture(capturesDir, currentSite())
}

export async function storeSiteCapture(
  capturesDir: string | undefined,
  runDir: string,
  siteKey: string,
): Promise<void> {
  if (capturesDir === undefined) return
  const target = join(runDir, CAPTURES_DIR, siteKey)
  await mkdir(target, {recursive: true})
  await Promise.all(
    [CAPTURE_FILE, STORED_PAGE_FILE]
      .filter((file) => existsSync(join(capturesDir, siteKey, file)))
      .map((file) => copyFile(join(capturesDir, siteKey, file), join(target, file))),
  )
}
