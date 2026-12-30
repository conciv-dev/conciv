export default {
  id: 'stamper',
  async setup(ctx) {
    await ctx.bundler.transform((editor) =>
      editor.add({
        transform(code, id) {
          if (!id.endsWith('/src/app.jsx')) return null
          return `${code}\nexport const stamperSawSource = ${code.includes('data-tsd-source')}\n`
        },
        resolveId(id) {
          return id === 'virtual:stamper' || id === 'stamped-package' ? `\0${id}` : null
        },
        load(id) {
          if (id === 'conciv:preamble') return 'globalThis.__stamperPreamble = true\n'
          return id === '\0virtual:stamper' || id === '\0stamped-package'
            ? "export const virtualGreeting = 'from the stamper'\n"
            : null
        },
      }),
    )
  },
}
