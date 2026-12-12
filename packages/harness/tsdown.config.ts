import {defineConfig} from 'tsdown'

const entry = [
  'src/adapters.ts',
  'src/local-sandbox.ts',
  'src/init/registry.ts',
  'src/init/agent-guide.ts',
  'src/init/detect.ts',
  'src/init/hub.ts',
  'src/init/claude.ts',
  'src/init/claude/state.ts',
  'src/init/claude/names.ts',
  'src/init/claude/files.ts',
  'src/init/json.ts',
  'src/init/paths.ts',
  'src/index.ts',
  'src/cwd.ts',
  'src/page.ts',
  'src/claude.ts',
  'src/codex.ts',
  'src/opencode.ts',
  'src/pi.ts',
]

export default defineConfig([
  {
    entry,
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: false,
    exports: true,
    fixedExtension: false,
    deps: {
      alwaysBundle: ['@tanstack/ai-acp', '@tanstack/ai-claude-code', '@tanstack/ai-codex', '@tanstack/ai-opencode'],
    },
  },
  {
    entry,
    platform: 'node',
    tsconfig: 'tsconfig.build.json',
    dts: {dtsOnly: true},
    unbundle: true,
    clean: false,
    fixedExtension: false,
  },
])
