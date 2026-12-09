import {afterEach, expect} from 'vitest'
import {page} from 'vitest/browser'
import {themes} from '../../src/storybook/preview.js'

const visualThemes = ['light', 'dark', 'light terminal', 'dark terminal'] as const

function isVisualStory(story: unknown) {
  return typeof story === 'function' && 'tags' in story && Array.isArray(story.tags) && story.tags.includes('visual')
}

afterEach(async (context) => {
  if (!('story' in context) || !isVisualStory(context.story)) return
  const root = document.documentElement
  const storyClass = root.className
  await document.fonts.ready
  for (const theme of visualThemes) {
    root.className = themes[theme]
    await expect.soft(page).toMatchScreenshot(theme.replace(' ', '-'))
  }
  root.className = storyClass
})
