import {figmaBrowserLayer} from './browser-figma.js'

const PROFILE_FOLDER = 'figma-browser-profile'

const VIEWPORT = {width: 1440, height: 900}

const launched = async (profile: string) => {
  const {chromium} = await import('playwright')
  return chromium.launchPersistentContext(profile, {
    headless: false,
    viewport: VIEWPORT,
    args: ['--hide-crash-restore-bubble', '--disable-blink-features=AutomationControlled'],
  })
}

export const playwrightFigmaBrowser = (input: {readonly storage: string; readonly profile: string | null}) =>
  figmaBrowserLayer({profile: input.profile ?? `${input.storage}/${PROFILE_FOLDER}`, launch: launched})
