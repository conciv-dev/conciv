import {Skill} from '@conciv/backend-plugin-api/effect'
import {AbsolutePath} from '@conciv/protocol/schema'

export const info: Skill.Info = {
  id: Skill.Id.make('viewport'),
  name: Skill.Name.make('Viewport'),
  description:
    "Show the user's own page at another viewport size, such as a phone at 390×844, without resizing the window, reloading or opening an iframe. Load it before your first viewport_set call.",
  path: AbsolutePath.make('skill://viewport/SKILL.md'),
  content: [
    '# Viewport',
    '',
    'Viewport emulation shows the page the user is looking at as it would be in a window of another size. It happens in their own tab: the page keeps its state, its route, its open dialogs and its scroll position, and reflows exactly as a real window of that size would make it reflow. Use it to check a responsive layout instead of asking the user to resize their window, and screenshot the page after it to see what they see.',
    '',
    '## The tool',
    '',
    '- `viewport_set({size: {width, height}})` shows the page at that size. Each side is a whole number of pixels between 200 and 4000; a size outside that is refused.',
    '- `viewport_set({size: null})` ends emulation and puts the page back at the real window size.',
    '- `tabId` names the browser tab to act on, from `browser_tabs.list`; leave it out only when your call comes from a page, which is then the tab it acts on. A call that names none and came from none is refused, with the open tabs listed.',
    '- It answers `{tabId, size, presetId}`: `size` is what the page is showing now, and `null` means the page is at its real size.',
    '',
    '## Working with it',
    '',
    '- It changes what the user sees, so the call asks them first and waits for their answer.',
    '- The size outlives a reload: the page comes back at it, so you do not call the tool again after a reload. Pass size: null when you are done, or the user keeps looking at the small layout.',
    '- Put the page back with `{size: null}` when you are done, unless the user asked to keep it. Nothing else ends it: it is the one change of yours that a reload does not undo.',
    '- It needs the page plugin, which conciv ships built in, to be active, and the page must be running the current build. A failure says which of the two it is and what to do: a page that is open but has no runtime wants a reload, and a page that is no longer open wants the user to open it again. Either way, repeating the same call unchanged will not help.',
    '- Changing the size is a change to the page, not a reading of it: it is never re-sent on your behalf when the tab reloads mid-call.',
  ].join('\n'),
}
