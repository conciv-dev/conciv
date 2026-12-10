import {afterEach, expect} from 'vitest'
import {page} from 'vitest/browser'
import {themes} from '../../src/storybook/preview.js'

const visualThemes = ['light', 'dark', 'light terminal', 'dark terminal'] as const
const shadowRoom = 8

function isVisualStory(story: unknown) {
  return typeof story === 'function' && 'tags' in story && Array.isArray(story.tags) && story.tags.includes('visual')
}

function renderedArea() {
  const boxes = Array.from(document.body.querySelectorAll(':scope > * > *'), (element) =>
    element.getBoundingClientRect(),
  ).filter((box) => box.width > 0 && box.height > 0)
  if (boxes.length === 0) return undefined
  const left = Math.max(0, Math.floor(Math.min(...boxes.map((box) => box.left)) - shadowRoom))
  const top = Math.max(0, Math.floor(Math.min(...boxes.map((box) => box.top)) - shadowRoom))
  const right = Math.min(window.innerWidth, Math.ceil(Math.max(...boxes.map((box) => box.right)) + shadowRoom))
  const bottom = Math.min(window.innerHeight, Math.ceil(Math.max(...boxes.map((box) => box.bottom)) + shadowRoom))
  return {x: left, y: top, width: right - left, height: bottom - top}
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve))
}

async function settledArea() {
  let previous = renderedArea()
  for (let frame = 0; frame < 60; frame += 1) {
    await nextFrame()
    const current = renderedArea()
    if (JSON.stringify(current) === JSON.stringify(previous)) return current
    previous = current
  }
  return previous
}

afterEach(async (context) => {
  if (!('story' in context) || !isVisualStory(context.story)) return
  const root = document.documentElement
  const storyClass = root.className
  await document.fonts.ready
  for (const theme of visualThemes) {
    root.className = themes[theme]
    await expect.soft(page).toMatchScreenshot(theme.replace(' ', '-'), {screenshotOptions: {clip: await settledArea()}})
  }
  root.className = storyClass
})
