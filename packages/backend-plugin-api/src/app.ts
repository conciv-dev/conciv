export interface App {
  readonly name: string
  readonly version: string
  readonly channel: string
  /**
   * Whether the user lets the agent inspect conciv itself: Settings › Advanced › "Let the agent inspect conciv", off
   * by default, per project or for all projects. While it is on, a plugin that reads or records the page includes
   * conciv's own UI and requests, read-only: the agent never acts on conciv, and the permission cards are never a
   * target. Reads the stored setting at each call.
   *
   * @example
   * ```ts
   * if (ctx.app.inspectable()) yield* includeConcivRequests()
   * ```
   */
  inspectable(): boolean
}
