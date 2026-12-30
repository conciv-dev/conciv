declare module '*.css?inline' {
  const css: string
  export default css
}

declare module '*?raw' {
  const contents: string
  export default contents
}
