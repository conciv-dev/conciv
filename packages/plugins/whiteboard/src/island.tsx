import {Portal} from 'solid-js/web'
import {useCanvas} from './canvas.js'
import {useWhiteboardDb} from './db.js'
import {useComments} from './comments.js'
import type {CursorEvent} from './rows.js'
import {createRoot} from 'react-dom/client'
import {useLiveCursors} from './live-cursors.js'
import {ErrorBoundary} from 'react-error-boundary'
import {canvasErrors} from './errors/canvas-errors.js'
import {createKeyed, usePlugin} from '@conciv/frontend-plugin-api'
import {createElement, type ReactNode, useSyncExternalStore} from 'react'
import type {CaptureUpdateActionType} from '@excalidraw/excalidraw/store'
import {type JSX, observable, onCleanup, onMount, untrack} from 'solid-js'
import type {OrderedExcalidrawElement} from '@excalidraw/excalidraw/element/types'
import {type CanvasBackground, readCanvasBackground, whiteboardStores} from './stores.js'
import {convertToExcalidrawElements, Excalidraw, exportToBlob, THEME} from '@excalidraw/excalidraw'
import type {
  AppState,
  Collaborator,
  ExcalidrawImperativeAPI,
  ExcalidrawProps,
  SocketId,
} from '@excalidraw/excalidraw/types'
import {
  type CanvasPort,
  createCanvasPending,
  createSceneVersions,
  elementsToRows,
  rowsToScene,
  type SceneElement,
} from './island-model.js'

const CAPTURE_NEVER: CaptureUpdateActionType = 'NEVER'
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

export function Island(props: {mount: HTMLElement}): JSX.Element {
  const db = useWhiteboardDb()
  const ctx = usePlugin<{stores: typeof whiteboardStores}>()
  const log = ctx.log
  const view = useCanvas()
  const comments = useComments()
  const cursors = useLiveCursors()
  const themeMode = (): Theme => ctx.appearance.mode()
  const background = (): CanvasBackground => readCanvasBackground(ctx.stores.canvas.value.transparent)
  const reportMountError = (error: unknown): void =>
    log.error({message: 'the excalidraw canvas failed to mount', action: 'whiteboard', surface: 'canvas', error})
  let container: HTMLDivElement | undefined
  let attached: ExcalidrawImperativeAPI | undefined
  let unsubscribeScroll: (() => void) | undefined
  const scene = createSceneVersions()

  const applyRemote = (): void => {
    const instance = attached
    const rows = [...db.canvasElements.state.values()]
    if (!instance || !scene.acceptRemote(rows, instance.getSceneElementsIncludingDeleted())) return
    instance.updateScene({elements: rowsToScene(rows), captureUpdate: CAPTURE_NEVER})
  }

  const writeLocal = (next: readonly SceneElement[]): void =>
    elementsToRows(db.room, scene.takeLocal(next)).forEach((row) => {
      void db.canvasElements.utils
        .write(row)
        .when('settled')
        .catch((error: unknown) => {
          log.error({
            message: 'a canvas element could not be saved',
            action: 'whiteboard',
            elementId: row.elementId,
            error,
          })
          scene.forget(row.elementId)
          applyRemote()
        })
    })

  const initialScene = () => {
    const rows = [...db.canvasElements.state.values()]
    scene.seed(rows)
    return {elements: rowsToScene(rows), appState: {viewBackgroundColor: background()}}
  }

  const skipOnPointer = (skip: () => void): (() => void) => {
    container?.addEventListener('pointerdown', skip, {once: true})
    return () => container?.removeEventListener('pointerdown', skip)
  }

  const canvas: CanvasPort = {
    toElements: (skeletons) => convertToExcalidrawElements(skeletons, {regenerateIds: false}),
    liveElements: () => attached?.getSceneElements(),
    render: (elements) =>
      exportToBlob({
        elements,
        files: attached?.getFiles() ?? {},
        appState: {exportBackground: true, viewBackgroundColor: EXPORT_BACKGROUND},
      }),
    skipOnPointer,
    drawAt: (point) => cursors.drawAt(point),
  }

  const sceneSubscription = db.canvasElements.subscribeChanges(applyRemote, {includeInitialState: true})
  const pending = createCanvasPending(db, canvas, {log})
  const pendingSubscription = db.canvasPending.subscribeChanges(
    () => pending.see([...db.canvasPending.state.values()]),
    {includeInitialState: true},
  )

  onCleanup(() => {
    sceneSubscription.unsubscribe()
    pendingSubscription.unsubscribe()
    unsubscribeScroll?.()
    attached = undefined
  })

  const themes = observable(themeMode)
  const subscribeTheme = (onChange: () => void): (() => void) => {
    const subscription = themes.subscribe(() => onChange())
    return () => subscription.unsubscribe()
  }
  const readTheme = (): Theme => untrack(themeMode)
  const ThemedExcalidraw = (canvasProps: ExcalidrawProps): ReactNode => {
    const theme = useSyncExternalStore(subscribeTheme, readTheme)
    return createElement(Excalidraw, {...canvasProps, theme: theme === 'dark' ? THEME.DARK : THEME.LIGHT})
  }

  const pushCursors = (events: readonly CursorEvent[]): void =>
    attached?.updateScene({collaborators: collaboratorsFrom(events), captureUpdate: CAPTURE_NEVER})

  createKeyed(() => cursors.cursors(), pushCursors)
  createKeyed(background, (viewBackgroundColor) =>
    attached?.updateScene({appState: {viewBackgroundColor}, captureUpdate: CAPTURE_NEVER}),
  )

  const closeLayersOnCanvasPointer = (): void => {
    const api = attached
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
    onCleanup(() => root.unmount())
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
            attached = instance
            const pushViewport = (): void => {
              const state = instance.getAppState()
              comments.setViewport({
                scrollX: state.scrollX,
                scrollY: state.scrollY,
                zoom: state.zoom,
                offsetLeft: state.offsetLeft,
                offsetTop: state.offsetTop,
              })
            }
            pushViewport()
            unsubscribeScroll?.()
            unsubscribeScroll = instance.onScrollChange(pushViewport)
            pushCursors(untrack(cursors.cursors))
            comments.registerPan((sceneX, sceneY) => {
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
        inert={!view.visible()}
        class={view.visible() ? CANVAS : `${CANVAS} invisible content-visibility-hidden`}
      />
    </Portal>
  )
}
