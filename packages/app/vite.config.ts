import {defineConfig, type Plugin} from 'vite'
import solid from 'vite-plugin-solid'
import UnoCSS from 'unocss/vite'
import {concivTest} from '@internal/vitest-config/conciv-test'

function classicScriptLoaders(): Plugin {
  return {
    name: 'conciv-classic-script-loaders',
    applyToEnvironment: (environment) => environment.name === 'widget',
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk' || !chunk.isEntry) continue
        this.emitFile({
          type: 'asset',
          fileName: `${chunk.name}.global.js`,
          source: `import(new URL(${JSON.stringify(chunk.fileName)}, document.currentScript.src).href)\n`,
        })
      }
    },
  }
}

const FOCUS_TRACKING_MODULE = /[\\/]@zag-js[\\/]focus-visible[\\/]/

function focusTrackerCopies(environmentName: string, copies: number): Plugin {
  return {
    name: `conciv-focus-tracker-copies-in-${environmentName}`,
    applyToEnvironment: (environment) => environment.name === environmentName,
    generateBundle(_options, bundle) {
      const inlined = Object.values(bundle).flatMap((chunk) =>
        chunk.type === 'chunk' ? chunk.moduleIds.filter((id) => FOCUS_TRACKING_MODULE.test(id)) : [],
      )
      if (inlined.length === copies) return
      this.error(
        `mount-impl claims zag's focus tracking so it never captures the panel's shadow root, which works only if it ` +
          `shares one @zag-js/focus-visible with the Ark components: this bundle inlines it ${inlined.length} times, ` +
          `not ${copies}`,
      )
    },
  }
}

const SERVER_MODULE = /__vite-browser-external|^node:|[\\/]evlog[\\/]dist[\\/]toolkit(?:\.mjs$|[\\/])/

function noServerCodeInWidget(): Plugin {
  return {
    name: 'conciv-no-server-code-in-widget',
    applyToEnvironment: (environment) => environment.name === 'widget',
    generateBundle(_options, bundle) {
      const reached = Object.values(bundle).flatMap((chunk) =>
        chunk.type === 'chunk'
          ? [...chunk.moduleIds, ...chunk.imports, ...chunk.dynamicImports].filter((id) => SERVER_MODULE.test(id))
          : [],
      )
      if (reached.length > 0)
        this.error(`the widget bundle reaches Node or evlog/toolkit code: ${[...new Set(reached)].join(', ')}`)
    },
  }
}

export default defineConfig({
  plugins: [
    UnoCSS(),
    solid(),
    classicScriptLoaders(),
    noServerCodeInWidget(),
    focusTrackerCopies('client', 0),
    focusTrackerCopies('widget', 1),
    concivTest({browser: true}),
  ],
  define: {'define.amd': 'false'},
  server: {warmup: {clientFiles: ['./src/mount-impl.tsx']}},
  builder: {},
  environments: {
    client: {
      build: {
        lib: {entry: {mount: 'src/mount.ts'}, formats: ['es']},
        emptyOutDir: false,
        rolldownOptions: {
          external: [
            /^solid-js(\/|$)(?!.*\?inline)/,
            /^effect(\/|$)(?!.*\?inline)/,
            /^@ark-ui\/(?!.*\?inline)/,
            /^@conciv\/(?!.*\?inline)/,
            /^@zag-js\/focus-visible$/,
          ],
        },
      },
    },
    widget: {
      consumer: 'client',
      define: {'process.env.NODE_ENV': '"production"'},
      build: {
        lib: {
          entry: {'conciv-widget': 'src/global-entry.ts', 'conciv-widget-native': 'src/native-entry.ts'},
          formats: ['es'],
        },
        emptyOutDir: false,
        rolldownOptions: {
          output: {
            entryFileNames: 'widget/[name]-[hash].js',
            chunkFileNames: 'widget/[name]-[hash].js',
            assetFileNames: 'widget/[name]-[hash][extname]',
            minify: true,
          },
        },
      },
    },
  },
})
