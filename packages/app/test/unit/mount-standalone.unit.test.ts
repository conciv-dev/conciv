import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {describe, expect, test} from 'vitest'
import {readdirSync, readFileSync} from 'node:fs'

describe('the standalone mount chunk carries its own Solid, Ark and ui kits, so a host on another Solid major still mounts the widget', () => {
  test('the standalone chunks import none of them, carry a copy of each, and hold one Solid for the widget, the kits and the plugins the widget hands its own modules to', () => {
    const dist = fileURLToPath(new URL('../../dist/standalone/', import.meta.url))
    const specifiers = (chunk: string) =>
      [
        ...readFileSync(join(dist, chunk), 'utf8').matchAll(/\bfrom\s*"([^"]+)"|\bimport\(\s*["']([^"']+)["']\s*\)/g),
      ].flatMap((match) => [match[1] ?? match[2] ?? []].flat())
    const loaded = new Set(['mount.js'])
    for (const chunk of loaded)
      for (const specifier of specifiers(chunk))
        if (specifier.startsWith('./') && specifier.endsWith('.js')) loaded.add(specifier.slice(2))
    const imported = [...loaded].flatMap(specifiers).filter((specifier) => !specifier.startsWith('.'))
    expect(imported.filter((specifier) => /^(solid-js|@ark-ui\/|@conciv\/ui-kit-)/.test(specifier))).toEqual([])

    const bundledModules = readdirSync(dist)
      .filter((name) => name.endsWith('.js'))
      .flatMap((name) =>
        [...readFileSync(join(dist, name), 'utf8').matchAll(/^\/\/ (\S+)$/gm)].map((match) => match[1] ?? ''),
      )
    expect(bundledModules.filter((source) => /node_modules\/solid-js\//.test(source))).not.toEqual([])
    expect(bundledModules.filter((source) => /node_modules\/@ark-ui\/solid\//.test(source))).not.toEqual([])
    expect(bundledModules.filter((source) => /ui-kit-[\w-]+\/(dist|src)\//.test(source))).not.toEqual([])
    expect([
      ...new Set(bundledModules.flatMap((source) => /(.*node_modules\/solid-js)\//.exec(source)?.slice(1) ?? [])),
    ]).toHaveLength(1)
  })
})
