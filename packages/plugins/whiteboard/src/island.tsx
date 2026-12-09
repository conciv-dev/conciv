import {observable, onCleanup, onMount, untrack, type JSX} from 'solid-js'
import {Portal} from 'solid-js/web'
import {createElement, useSyncExternalStore, type ReactNode} from 'react'
import {ErrorBoundary} from 'react-error-boundary'
import {createRoot} from 'react-dom/client'
import {Excalidraw, THEME, convertToExcalidrawElements, exportToBlob} from '@excalidraw/excalidraw'
import type {
  AppState,
  Collaborator,
  ExcalidrawImperativeAPI,
  ExcalidrawProps,
  SocketId,
} from '@excalidraw/excalidraw/types'
import type {OrderedExcalidrawElement} from '@excalidraw/excalidraw/element/types'
import type {CaptureUpdateActionType} from '@excalidraw/excalidraw/store'
import {Deferred, Effect, Exit, Ref, Scope, Stream, SubscriptionRef} from 'effect'
import {useWhiteboardDb} from './db.js'
import type {LiveCursors} from './live-cursors.js'
import type {CursorEvent} from './rows.js'
import type {Viewport} from './coords.js'
import {
  makeCanvasPending,
  makeSceneVersions,
  elementsToRows,
  rowsToScene,
  type CanvasPort,
  type SceneElement,
} from './island-model.js'
import type {CanvasBackground} from './stores.js'
import {useWhiteboardRuntime} from './solid-runtime.js'
import {canvasErrors} from './errors/canvas-errors.js'
import {Log} from '@conciv/frontend-plugin-api'

const CAPTURE_NEVER: CaptureUpdateActionType = 'NEVER'
const PENDING_REMOVE_RETRY_MS = 100
const EXPORT_BACKGROUND = '#ffffff'

const CANVAS = 'fixed inset-0 pointer-events-auto'

const mountFailedFallback = createElement('div', null, 'canvas failed')

type Theme = 'light' | 'dark'

const isSocketId = (id: string): id is SocketId => id.length > 0
const collaboratorsFrom = (cursors: readonly CursorEvent[]): Map<SocketId, Collaborator> =>
  new Map(
    cursors.flatMap((cursor): [SocketId, Collaborator][] =>
      isSocketId(cursor.peerId)
        ? [
            [
              cursor.peerId,
              {
                username: cursor.name,
                color: {background: cursor.color, stroke: cursor.color},
                pointer: {x: cursor.x, y: cursor.y, tool: 'pointer'},
              },
            ],
          ]
        : [],
    ),
  )

const keptSidebar = (state: AppState): AppState['openSidebar'] =>
  state.defaultSidebarDockedPreference ? state.openSidebar : null

export function Island(props: {
  mount: HTMLElement
  room: string
  theme: Theme
  background: CanvasBackground
  visible: boolean
  onViewport: (viewport: Viewport) => void
  registerPan: (pan: (sceneX: number, sceneY: number) => void) => void
  cursors: LiveCursors
}): JSX.Element {
  const db = useWhiteboardDb()
  const runtime = useWhiteboardRuntime()
  const reportMountError = (error: unknown): void =>
    void runtime.runFork(
      Log.error('the excalidraw canvas failed to mount', {plugin: 'whiteboard', surface: 'canvas', cause: error}),
    )
  let container: HTMLDivElement | undefined
  const islandScope = runtime.runSync(Scope.make())
  const scene = runtime.runSync(makeSceneVersions())
  const attached = Ref.makeUnsafe<ExcalidrawImperativeAPI | undefined>(undefined)

  const applyRemote = (): void => {
    const instance = Ref.getUnsafe(attached)
    const rows = [...db.canvasElements.state.values()]
    if (!instance || !runtime.runSync(scene.acceptRemote(rows, instance.getSceneElementsIncludingDeleted()))) return
    instance.updateScene({elements: rowsToScene(rows), captureUpdate: CAPTURE_NEVER})
  }

  const writeLocal = (next: readonly SceneElement[]): void =>
    elementsToRows(db.room, runtime.runSync(scene.takeLocal(next))).forEach((row) => db.canvasElements.utils.write(row))

  const initialScene = () => {
    const rows = [...db.canvasElements.state.values()]
    runtime.runSync(scene.seed(rows))
    return {elements: rowsToScene(rows), appState: {viewBackgroundColor: props.background}}
  }

  const skipOnPointer = (skipped: Deferred.Deferred<void>) => {
    const skip = (): void => void runtime.runSync(Deferred.succeed(skipped, undefined))
    return Effect.acquireRelease(
      Effect.sync(() => container?.addEventListener('pointerdown', skip, {once: true})),
      () => Effect.sync(() => container?.removeEventListener('pointerdown', skip)),
    )
  }

  const canvas: CanvasPort = {
    toElements: (skeletons) => convertToExcalidrawElements(skeletons, {regenerateIds: false}),
    liveElements: () => Ref.getUnsafe(attached)?.getSceneElements(),
    render: (elements) =>
      exportToBlob({
        elements,
        files: Ref.getUnsafe(attached)?.getFiles() ?? {},
        appState: {exportBackground: true, viewBackgroundColor: EXPORT_BACKGROUND},
      }),
    skipOnPointer,
    drawAt: (point) => void runtime.runFork(props.cursors.drawAt(point)),
  }

  const sceneSubscription = db.canvasElements.subscribeChanges(applyRemote, {includeInitialState: true})
  const pending = runtime.runSync(
    makeCanvasPending(db, canvas, {removeRetryMs: PENDING_REMOVE_RETRY_MS}).pipe(Scope.provide(islandScope)),
  )
  const pendingSubscription = db.canvasPending.subscribeChanges(
    () => runtime.runFork(pending.see([...db.canvasPending.state.values()])),
    {includeInitialState: true},
  )

  onCleanup(() => {
    sceneSubscription.unsubscribe()
    pendingSubscription.unsubscribe()
    runtime.runFork(Scope.close(islandScope, Exit.void))
  })

  const themes = observable(() => props.theme)
  const backgrounds = observable(() => props.background)
  const subscribeTheme = (onChange: () => void): (() => void) => {
    const subscription = themes.subscribe(() => onChange())
    return () => subscription.unsubscribe()
  }
  const readTheme = (): Theme => untrack(() => props.theme)
  const ThemedExcalidraw = (canvasProps: ExcalidrawProps): ReactNode => {
    const theme = useSyncExternalStore(subscribeTheme, readTheme)
    return createElement(Excalidraw, {...canvasProps, theme: theme === 'dark' ? THEME.DARK : THEME.LIGHT})
  }

  const closeLayersOnCanvasPointer = (): void => {
    const api = Ref.getUnsafe(attached)
    const state = api?.getAppState()
    if (!api || !state) return
    const openSidebar = keptSidebar(state)
    if (state.openMenu === null && openSidebar === state.openSidebar) return
    api.updateScene({appState: {openMenu: null, openSidebar}, captureUpdate: CAPTURE_NEVER})
  }

  const renderExcalidraw = (): void => {
    if (!container || !container.isConnected) {
      return reportMountError(canvasErrors.CONTAINER_DETACHED())
    }
    const root = createRoot(container)
    runtime.runSync(
      Scope.addFinalizer(
        islandScope,
        Effect.sync(() => root.unmount()),
      ),
    )
    root.render(
      createElement(
        ErrorBoundary,
        {fallback: mountFailedFallback, onError: reportMountError},
        createElement(ThemedExcalidraw, {
          initialData: initialScene,
          zenModeEnabled: true,
          viewModeEnabled: false,
          isCollaborating: true,
          excalidrawAPI: (instance: ExcalidrawImperativeAPI) => {
            runtime.runSync(Ref.set(attached, instance))
            const background = backgrounds.subscribe((viewBackgroundColor) =>
              instance.updateScene({appState: {viewBackgroundColor}, captureUpdate: CAPTURE_NEVER}),
            )
            runtime.runSync(
              Scope.addFinalizer(
                islandScope,
                Effect.sync(() => background.unsubscribe()),
              ),
            )
            const pushViewport = (): void => {
              const state = instance.getAppState()
              props.onViewport({
                scrollX: state.scrollX,
                scrollY: state.scrollY,
                zoom: state.zoom,
                offsetLeft: state.offsetLeft,
                offsetTop: state.offsetTop,
              })
            }
            pushViewport()
            const unsubscribeScroll = instance.onScrollChange(pushViewport)
            runtime.runSync(Scope.addFinalizer(islandScope, Effect.sync(unsubscribeScroll)))
            runtime.runFork(
              Stream.runForEach(SubscriptionRef.changes(props.cursors.cursors), (cursors) =>
                Effect.sync(() =>
                  instance.updateScene({collaborators: collaboratorsFrom(cursors), captureUpdate: CAPTURE_NEVER}),
                ),
              ).pipe(Effect.forkIn(islandScope)),
            )
            props.registerPan((sceneX, sceneY) => {
              const state = instance.getAppState()
              instance.updateScene({
                appState: {
                  scrollX: state.width / (2 * state.zoom.value) - sceneX,
                  scrollY: state.height / (2 * state.zoom.value) - sceneY,
                },
                captureUpdate: CAPTURE_NEVER,
              })
            })
          },
          onChange: (elements: readonly OrderedExcalidrawElement[]) => writeLocal(elements),
          onPointerDown: closeLayersOnCanvasPointer,
        }),
      ),
    )
  }

  onMount(renderExcalidraw)

  return (
    <Portal mount={props.mount}>
      <div
        ref={(element) => (container = element)}
        role="region"
        aria-label="Whiteboard canvas"
        inert={!props.visible}
        class={props.visible ? CANVAS : `${CANVAS} invisible content-visibility-hidden`}
      />
    </Portal>
  )
}
