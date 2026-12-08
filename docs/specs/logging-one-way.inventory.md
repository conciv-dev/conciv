# Logging cleanup inventory

Generated from branch `feat/engine-logs-through-evlog` at `481eab30e8`. Every line is a place the bans in `logging-one-way.md` will flag. Done means this list is empty and lint plus the guard test pass.

## Effect.log*, Effect.annotateLogs, Effect.withLogSpan calls (288)

```
packages/simulation/src/control-server.ts:75        ? Effect.logError('a simulation error the procedure does not declare', {path: options.path, error: failure})
packages/simulation/src/control-server.ts:139          Effect.catch((error) => Effect.logWarning(`${options.label} did not close cleanly`, error)),
packages/backend-plugin-api/src/promise/adapter.ts:221              void deliver().catch((error: unknown) => run(Effect.logError(error)))
packages/simulation/src/backend/simulated-ui.ts:163        }).pipe(Effect.catch((error) => Effect.logError('conciv drive ui websocket did not start', error))),
packages/plugins/recorder/src/recordings.ts:106          yield* prune.pipe(Effect.catch((error) => Effect.logError('pruning old recordings failed', error)))
packages/plugins/recorder/src/recordings.ts:157            sweep.pipe(Effect.catch((error) => Effect.logError('sweeping old recordings failed', error))),
packages/plugins/recorder/src/renderer-cache.ts:28                Effect.logWarning('the keyframe renderer could not launch', unavailable).pipe(
packages/plugins/recorder/src/boot.ts:50          return Effect.logError('recorder: the page capture could not start', command.error)
packages/plugins/recorder/src/boot.ts:58          onFailure: (error) => Effect.logError('recorder: the recorder state could not be read', error),
packages/plugins/recorder/src/recorder.ts:52    return Effect.logError('a recorder event was not delivered', error)
packages/plugins/recorder/src/player-follow.ts:19          Stream.tapError((error) => Effect.logWarning('recorder: the replay stopped following new events', err
packages/plugins/recorder/src/runtime.ts:20      .pipe(Effect.catch((failed) => Effect.as(Effect.logError('rendering the keyframes failed', failed), Option.none
packages/client/src/connection/engine-connection.ts:132          : Effect.logError('[conciv] the engine token storage failed', error).pipe(Effect.as(fallback)),
packages/client/src/connection/engine-connection.ts:257        Effect.logError('[conciv] the host could not provide an engine token', error).pipe(Effect.as(unde
packages/client/src/connection/engine-connection.ts:363        Effect.catch((error) => Effect.logError('[conciv] the rpc peer did not close cleanly', error)),
packages/client/src/connection/engine-connection.ts:410          Effect.logError('[conciv] the dev server sent a frame the rpc client could not read', error).pi
packages/client/src/connection/engine-connection.ts:431        .pipe(Effect.catch((error) => Effect.logError('[conciv] the trust frame could not be sent', error
packages/client/src/connection/engine-connection.ts:474                    Effect.catch((error) => Effect.logError('[conciv] a connection listener failed', erro
packages/client/src/connection/engine-connection.ts:675          Effect.logError('[conciv] the dev server could not be reached for the trust check', error).pipe
packages/plugins/recorder/src/panel.ts:45        .pipe(Effect.catch((error) => Effect.logWarning('recorder: the viewer lease could not be renewed', error)))
packages/plugins/recorder/src/panel.ts:59          Effect.andThen(Effect.logError('recorder: a panel action failed', error), dispatch({type: 'failed', attempt})
packages/frontend-app-api/src/plugin/bundle-source.ts:270            Effect.andThen(Effect.logError('[plugin] plugin listing failed', failed.cause), firstListed
packages/frontend-app-api/src/plugin/bundle-source.ts:274          (cause) => Effect.logError('[plugin] plugin host command failed', command.type, cause),
packages/frontend-app-api/src/plugin/bundle-source.ts:407          Effect.logError('[plugin] plugin bundle read failed', pluginId, cause).pipe(
packages/frontend-app-api/src/plugin/bundle-source.ts:545                Effect.catch((cause) => Effect.logError('[plugin] a plugin source listener failed', cau
packages/plugins/recorder/src/capture-session.ts:51            Effect.logError('recorder: the page capture could not resume', command.error),
packages/plugins/recorder/src/flusher.ts:38        Effect.tapError((error) => Effect.logWarning('recorder: a flush failed', error)),
packages/plugins/recorder/src/recording-card.tsx:29              Effect.logError('recorder: the recording could not be exported', error),
packages/frontend-defaults/src/data/forget-deleted-sessions.ts:65      (cause) => Effect.logError('[conciv] stopped reading session deletions', cause),
packages/frontend-defaults/src/data/forget-deleted-sessions.ts:86      (cause) => Effect.logError('[conciv] stopped following the session search index', cause),
packages/plugins/test-runner/src/run.ts:66              return Effect.logWarning('the test runner child sent a line that is not a child message').pipe(
packages/plugins/test-runner/src/run.ts:67                Effect.annotateLogs({plugin: 'test-runner', runner: spec.id, line}),
packages/backend-app-api/src/plugin/source.ts:25              Effect.logDebug('[plugin] watching a plugin source file failed; the plugin load reports it').pipe(
packages/backend-app-api/src/plugin/source.ts:26                Effect.annotateLogs({file, error}),
packages/backend-app-api/src/plugin/source.ts:68        Effect.logDebug('[plugin] a plugin source file could not be read, so it counts as missing').pipe(
packages/backend-app-api/src/plugin/source.ts:69          Effect.annotateLogs({file, error}),
packages/plugins/test-runner/src/follow.ts:55        return Effect.logError(effect.message).pipe(Effect.annotateLogs({plugin: 'test-runner', cause: effect.error
packages/backend-app-api/src/util/npm.ts:336                Effect.logWarning('failed to remove stale npm generation', {dir, name, cause}),
packages/plugins/test-runner/src/vitest-run.ts:107        Effect.logWarning('vitest did not close').pipe(
packages/plugins/test-runner/src/vitest-run.ts:108          Effect.annotateLogs({plugin: 'test-runner', cause: error.message}),
packages/plugins/test-runner/src/plugin-experimental.tsx:299          Effect.logError('[test-runner] the failing test did not open', cause).pipe(
packages/plugins/test-runner/src/test-runner.ts:72            .pipe(Effect.catchCause((cause) => Effect.logError('a live test event was not delivered', cause)))
packages/backend-app-api/src/core/filesystem/watcher.ts:119                        Effect.andThen(Effect.logInfo('watcher stopped', {path: key.target, type: key
packages/backend-app-api/src/core/filesystem/watcher.ts:128              yield* Effect.logInfo('watcher started', {
packages/backend-app-api/src/core/filesystem/watcher.ts:142          yield* Effect.logInfo('watcher subscribe', {
packages/backend-app-api/src/core/filesystem/watcher.ts:224          Effect.logError('the watcher binding path could not be read', {error}).pipe(Effect.as(undef
packages/backend-app-api/src/core/filesystem/watcher.ts:237                  Effect.runFork(Effect.logError('watcher callback failed', {path: directory, error})
packages/backend-app-api/src/core/filesystem/watcher.ts:273                  : Effect.logError('failed to watch directory', {path: directory, error}).pipe(Effec
packages/backend-app-api/src/core/filesystem/watcher.ts:291      return Effect.logError('watcher backend not supported', {directory, platform: process.platform}
packages/backend-app-api/src/core/filesystem/watcher.ts:296      if (error) Effect.runFork(Effect.logError('watcher callback failed', {error}))
packages/backend-app-api/src/core/filesystem/watcher.ts:299          Effect.runFork(Effect.logError('failed to unsubscribe', {directory, error: unsubscribeError
packages/backend-app-api/src/core/filesystem/watcher.ts:313            .catch((error: unknown) => Effect.runFork(Effect.logError('failed to unsubscribe', {direc
packages/backend-app-api/src/core/filesystem/watcher.ts:318        Effect.logError('failed to subscribe', {
packages/plugins/ios/src/client.tsx:89        Effect.logWarning(error.message).pipe(Effect.annotateLogs({plugin: 'ios', part: 'client'})),
packages/backend-app-api/src/core/bus.ts:362              (cause) => Effect.logError('Event listener failed', {eventID: event.id, eventType: event.type, cause})
packages/backend-app-api/src/core/rpc.ts:128            Effect.logError('rpc handler failed', {rpc: rpcId, method: name, defect}).pipe(
packages/plugins/tanstack/src/serverfn-trace.ts:58          Effect.logDebug('tanstack: undecodable server-function request').pipe(
packages/plugins/tanstack/src/serverfn-trace.ts:59            Effect.annotateLogs({url: diagnostic.url, reason: error.message}),
packages/plugins/ios/src/bridge.ts:93        yield* Effect.logWarning(effect.message).pipe(Effect.annotateLogs({plugin: 'ios', part: 'bridge'}))
packages/backend-app-api/src/core/plugin/update.ts:38                Effect.tapCause((cause) => Effect.logWarning('failed to check plugin update', {target, caus
packages/plugins/tanstack/src/devtools-flight.ts:193                      Effect.logError(`tanstack: devtools flight ${action.type} failed`, cause),
packages/backend-app-api/src/core/plugin/host.ts:261            Effect.logWarning('ignoring unknown event types', {pluginId, types: unknown}).pipe(Effect.as(eve
packages/backend-app-api/src/core/plugin/host.ts:326            Effect.catchCause((cause) => Effect.logWarning(`Job ${input.id} could not reach its session`, ca
packages/backend-app-api/src/core/tool.ts:231              Effect.logError(`Skipping invalid ${kind} registration`, {
packages/backend-app-api/src/core/plugin/supervisor.ts:68          return Effect.logWarning('failed to load plugin', {target: operation.target, ref, cause}).pip
packages/backend-app-api/src/core/plugin/supervisor.ts:233            yield* activate().pipe(Effect.catchCause((cause) => Effect.logError('failed to reload plug
packages/backend-app-api/src/core/credential.ts:136              return Effect.logError(message, {...fields, errors}).pipe(
packages/backend-app-api/src/core/credential.ts:199          yield* Effect.logWarning('credential update skipped', {credentialId: id, reason: 'credential_missin
packages/backend-app-api/src/core/credential.ts:211          yield* Effect.logWarning('credential update skipped', {credentialId: id, reason: 'credential_remove
packages/backend-app-api/src/core/credential.ts:214        yield* Effect.logInfo('credential updated', {
packages/backend-app-api/src/core/credential.ts:232                yield* Effect.logInfo('credential refresh skipped', {credentialId: id, reason: 'already_refre
packages/backend-app-api/src/core/credential.ts:242                yield* Effect.logWarning('credential refresh discarded', {
packages/backend-app-api/src/core/credential.ts:290          yield* Effect.logInfo('credential created', {
packages/backend-app-api/src/core/credential.ts:323            yield* Effect.logInfo('credential activated', {integrationId, credentialId: id})
packages/backend-app-api/src/core/credential.ts:354          yield* Effect.logInfo('credential removed', {
packages/backend-app-api/src/core/plugin/module.ts:112    yield* Effect.log('loading plugin', {id: operation.target, entrypoint: found})
packages/backend-app-api/src/core/plugin.ts:205        yield* Effect.logWarning(
packages/backend-app-api/src/core/plugin.ts:260                              Effect.logError('failed to clean up plugin', {'plugin.id': id, cause}),
packages/backend-app-api/src/core/plugin.ts:293                      yield* Effect.logError('failed to restore plugin; deactivating', {
packages/backend-app-api/src/core/plugin.ts:311            yield* Effect.logWarning('disabled plugin after transform failure', {
packages/backend-app-api/src/core/plugin.ts:324                  yield* Effect.logWarning('failed to refresh state after disabling plugin', {
packages/backend-app-api/src/core/plugin.ts:335                  Effect.logWarning('failed to clean up disabled plugin', {
packages/backend-app-api/src/core/plugin.ts:347                Effect.logError('failed to report disabled plugin', {
packages/backend-app-api/src/core/integration/attempts.ts:71      Effect.tapError((cause) => Effect.logWarning('integration authorization failed', {errorType: e
packages/backend-app-api/src/core/integration/attempts.ts:82    Effect.logWarning('integration attempt failed', {attemptId, integrationId, errorType: errorType(
packages/backend-app-api/src/core/integration/attempts.ts:222      Effect.logInfo('integration oauth attempt closed', {
packages/backend-app-api/src/core/integration/attempts.ts:322          yield* Effect.logWarning('authentication command failed', {
packages/backend-app-api/src/core/integration/attempts.ts:391          Effect.logInfo('integration oauth attempt closed', {
packages/backend-app-api/src/core/config/plugin/source.ts:84          reload().pipe(Effect.catchCause((cause) => Effect.logError('failed to reload plugin watche
packages/backend-app-api/src/core/config/plugin/source.ts:127                Effect.logError('configured plugin watch failed', {target: input.path, cause}).pipe
packages/backend-app-api/src/core/config/plugin/source.ts:220          yield* Effect.logWarning('configured plugin path must be a directory', {target: operation
packages/publish/src/cli.ts:315      status: (text) => Effect.logDebug(text),
packages/publish/src/cli.ts:317      line: (text) => Effect.logInfo(text),
packages/publish/src/cli.ts:318      warn: (text) => Effect.logWarning(text),
packages/publish/src/cli.ts:319      list: (title, lines) => Effect.logInfo(`${title}\n${lines.join('\n')}`),
packages/publish/src/cli.ts:325    return Effect.logDebug(`running ${command}`).pipe(
packages/publish/src/cli.ts:337      Effect.tap(([duration]) => Effect.logDebug(`${command} took ${Duration.format(duration)}`)),
packages/publish/src/cli.ts:339      Effect.annotateLogs('package', name),
packages/publish/src/cli.ts:376        Effect.logWarning(`npm trust list failed\n${failure.output}`).pipe(
packages/publish/src/cli.ts:377          Effect.annotateLogs('package', name),
packages/publish/src/cli.ts:556      yield* Effect.logError(output).pipe(Effect.annotateLogs('package', name))
packages/plugins/terminal/src/terminal-transport.ts:64      Effect.catch((cause) => Effect.logWarning('[terminal] the terminal output stream ended', cause)),
packages/plugins/terminal/src/terminal-driver.ts:52            Effect.logError('[terminal] removing the session terminal failed', cause).pipe(
packages/plugins/terminal/src/terminal-driver.ts:93      Stream.tapError((cause) => Effect.logWarning('[terminal] following deleted sessions failed', cause)),
packages/plugins/page/src/queue.ts:124          Effect.logWarning(`Journaling queued action ${index} of ${entry.queueId} failed`, cause),
packages/backend-defaults/src/turn.ts:110        Effect.logError('[chat] the system prompt file is unreadable, using the inline text', {
packages/backend-defaults/src/turn.ts:291          Effect.logError('[chat] checking the harness login failed, the turn runs', {harness: harness.id, error}),
packages/plugins/insights/src/insights.ts:22    return Effect.logError('[insights] an insights event was not delivered', error)
packages/plugins/insights/src/insights.ts:101              }).pipe(Effect.catchCause((cause) => Effect.logError('[insights] reading a changed row failed', cause
packages/plugins/insights/src/insights.ts:103            Effect.catchCause((cause) => Effect.logError('[insights] the row change stream ended', cause)),
packages/backend-defaults/src/engine/event-feed.ts:61            Effect.logError('Failed to encode public event', {
packages/plugins/whiteboard/src/overlay.tsx:15      Effect.logError('the canvas failed to open', error).pipe(
packages/plugins/whiteboard/src/overlay.tsx:16        Effect.annotateLogs({plugin: 'whiteboard', surface: 'canvas'}),
packages/plugins/insights/src/views.ts:109    }).pipe(Effect.catchCause((cause) => Effect.logError('[insights] recomputing the watched views failed', cause)))
packages/backend-defaults/src/engine/engine-login.ts:131          Effect.logInfo('[core] a browser asked for a login code').pipe(
packages/backend-defaults/src/engine/engine-login.ts:132            Effect.annotateLogs({expiresAt: issued.expiresAt, requester}),
packages/backend-defaults/src/engine/engine-login.ts:192      runtime.runFork(Effect.logError('[core] the trusted browsers file could not be read', {stateDir, e
packages/backend-defaults/src/engine/engine-login.ts:366                Effect.logError('[core] the login code that replaces an expired one could not be printed
packages/backend-defaults/src/engine/engine-login.ts:380          }).pipe(Effect.tapError((error) => Effect.logError('[core] a login code could not be printed',
packages/plugins/whiteboard/src/whiteboard-db.ts:35        Effect.logError('a change could not be saved', error).pipe(Effect.annotateLogs({plugin: 'whiteboard',
packages/plugins/whiteboard/src/live-cursors.ts:36          return Effect.logWarning('[whiteboard] a cursor event did not match its schema', parsed.error)
packages/plugins/whiteboard/src/live-cursors.ts:48        Effect.tapError((error) => Effect.logWarning('[whiteboard] the cursor events stopped; following again'
packages/plugins/whiteboard/src/live-cursors.ts:69          Effect.tapError((error) => Effect.logWarning('[whiteboard] the drawing cursor was not shared', error
packages/backend-defaults/src/engine/api/call-trace.ts:79          Effect.logError('[hub] saving an outside call to the chat failed', {threadId: run.threadId, e
packages/plugins/whiteboard/src/thread.tsx:121          Effect.catchCause((cause) => Effect.logError('the delete confirm failed', cause)),
packages/plugins/whiteboard/src/thread.tsx:122          Effect.annotateLogs({plugin: 'whiteboard', thread: root.id}),
packages/backend-defaults/src/engine/api/rpc/sessions.ts:60        Effect.logError('[core] listing the native sessions failed, its sessions list from their rows
packages/backend-defaults/src/engine/api/rpc/sessions.ts:80        Effect.logError('[core] reading a native session failed', {harness: row.harnessKind, nativeId
packages/backend-defaults/src/engine/api/rpc/sessions.ts:109        Effect.logError('[core] previewing a native session failed', {harness: harnessKind, nativeId
packages/backend-defaults/src/engine/api/rpc/sessions.ts:196      Effect.logWarning(`[core] ${error.message}`).pipe(
packages/backend-defaults/src/engine/api/rpc/sessions.ts:197        Effect.annotateLogs({harness: harness.id, error}),
packages/plugins/whiteboard/src/comment-compose.ts:54            Effect.tapError((error) => Effect.logWarning('[whiteboard] the element pick failed', error)),
packages/plugins/whiteboard/src/comment-compose.ts:72              Effect.logWarning('[whiteboard] the comments never bound, the comment was not added', error).
packages/plugins/design/src/catalog/catalog.ts:241                      Effect.as(Effect.logWarning(`design skipped the tokens of ${file}: it does not parse`, c
packages/backend-defaults/src/engine/api/rpc/hub.ts:38        runtime.runFork(Effect.logError('[core] the conciv home db could not be read', {home, error}))
packages/backend-defaults/src/engine/api/rpc/hub.ts:69          updated.ok ? Effect.void : Effect.logWarning('[core] the conciv hub could not be updated', {home
packages/backend-defaults/src/engine/api/rpc/hub.ts:71        Effect.catch((error) => Effect.logError('[core] the conciv hub could not be updated', {home, error
packages/plugins/page/src/tools.ts:169    return write.pipe(Effect.catchCause((cause) => Effect.logWarning(message, cause)))
packages/plugins/design/src/catalog/module-walk.ts:51              Effect.as(Effect.logDebug('design walk skipped an unreadable file', file, cause), null),
packages/plugins/design/src/catalog/module-walk.ts:64              Effect.as(Effect.logDebug('design walk skipped an unparsed file', file, cause), null),
packages/plugins/design/src/catalog/module-walk.ts:74            Effect.catch((cause) => Effect.as(Effect.logDebug('design walk skipped an unparsed page', file,
packages/plugins/design/src/catalog/module-walk.ts:87              Effect.as(Effect.logDebug('design walk could not resolve', request, directory, cause), UNRESO
packages/plugins/design/src/catalog/module-walk.ts:213                  Effect.as(Effect.logDebug('design walk could not read a tsconfig', file, cause), {file,
packages/plugins/whiteboard/src/whiteboard.ts:48    return (error: unknown) => Effect.logError(`[whiteboard] a ${name} event was not announced`, error)
packages/plugins/whiteboard/src/whiteboard.ts:79            Effect.catch((error) => Effect.logError(`[whiteboard] the draft of ${sessionId} was not committed`,
packages/plugins/design/src/tools/design-get.ts:116        Effect.as(Effect.logWarning('design_get could not read the tab route, design_check measures /', failu
packages/backend-defaults/src/engine/api/rpc/mount.ts:150          Effect.logError('an engine error the procedure does not declare', {path: options.path, error:
packages/backend-defaults/src/engine/api/rpc/router.ts:359        Effect.logError('rpc call failed', {rpc: input.rpcId, method: input.method, defect}).pipe(
packages/plugins/design/src/design.ts:122          Effect.logWarning('design could not read the React version, component refs stamped as React 19', failure),
packages/plugins/whiteboard/src/enrich-worker.ts:14    Effect.logError(`[whiteboard] comment ${id} was not enriched`, error)
packages/backend-defaults/src/util/observability/log-store.ts:190          yield* Effect.logDebug('[logs] cleanup deleted the logs older than the retention').pi
packages/backend-defaults/src/util/observability/log-store.ts:191            Effect.annotateLogs({retentionMinutes: retention.totalMinutes, cutoff, deleted}),
packages/backend-defaults/src/util/observability/log-store.ts:196            Effect.logWarning('[logs] the cleanup of the stored logs failed').pipe(
packages/backend-defaults/src/util/observability/log-store.ts:197              Effect.annotateLogs({error}),
packages/plugins/design/src/check/checker.ts:122                  Effect.as(Effect.logWarning('design dropped an image it cannot decode', failure), null),
packages/plugins/design/src/check/checker.ts:144                      Effect.logWarning('design could not load the page pictures, image rows use the screen', fa
packages/plugins/design/src/check/checker.ts:204                            Effect.logWarning(
packages/plugins/page/src/connection.ts:221            onNone: () => Effect.logWarning(`Page permission sync for ${sessionId} timed out`),
packages/plugins/page/src/connection.ts:226        Effect.catchCause((cause) => Effect.logWarning(`Page permission sync for ${sessionId} failed`, cause)),
packages/plugins/page/src/connection.ts:232        .pipe(Effect.catchCause((cause) => Effect.logWarning('Cancelling a page request failed', cause)))
packages/plugins/page/src/connection.ts:424        Effect.catchCause((cause) => Effect.logWarning(`Announcing queue ${started.queueId} failed`, cause)),
packages/plugins/page/src/connection.ts:527              Effect.logWarning('Saving a grabbed element failed', error).pipe(
packages/plugins/page/src/connection.ts:561      Effect.catchCause((cause) => Effect.logWarning('Page stopped following browser tabs', cause)),
packages/plugins/design/src/read/design-cache.ts:43                Effect.as(Effect.logWarning(`design cache ${entry} does not decode, read again`, cause), null
packages/plugins/design/src/read/design-cache.ts:52                    Effect.logWarning(`design cache image ${decoded.image} is unreadable, read again`, cause)
packages/backend-defaults/src/ai/delivery.ts:111          runtime.runFork(Effect.logError('[ai] a run failed outside its stream', {runId: params.runId, error}))
packages/backend-defaults/src/engine/api/mcp.ts:118          deps.runtime.runFork(Effect.logWarning('[mcp] a tool call failed outside its tool', {error}))
packages/backend-defaults/src/engine/api/mcp.ts:189      onerror: (error) => deps.runtime.runFork(Effect.logError('[mcp] the MCP server failed', {error})),
packages/backend-defaults/src/ai/chat-server.ts:614      warn: (message) => config.runtime.runFork(Effect.logWarning(`[ai] ${message}`)),
packages/backend-defaults/src/ai/chat-server.ts:615      error: (message, meta) => config.runtime.runFork(Effect.logError(`[ai] ${message}`, {cause: meta?.error
packages/backend-defaults/src/ai/chat-server.ts:716            Effect.logError('[ai] saving the reply so far of a run failed', {runId: turn.runId, error}),
packages/backend-defaults/src/ai/chat-server.ts:726          config.runtime.runFork(Effect.logError('[ai] ending a run failed', {runId: turn.runId, error}))
packages/backend-defaults/src/ai/chat-server.ts:816              Effect.logError('[ai] saving the stopped turn of a run failed', {runId: turn.runId, error}),
packages/backend-defaults/src/ai/quickjs-thread.ts:89    pool.on('error', (error: Error) => runtime.runFork(Effect.logError('[ai] the QuickJS worker failed', {e
packages/backend-defaults/src/ai/quickjs-thread.ts:105      Effect.logWarning('[ai] the QuickJS pool still held workers after shutting down; terminating them',
packages/backend-defaults/src/ai/quickjs-thread.ts:196    runtime.runFork(Effect.logError('[ai] the QuickJS worker failed', {name, message}))
packages/backend-defaults/src/ai/code-mode.ts:72        Effect.logError('[ai] the code mode driver failed to start', {driver: '@tanstack/ai-isolate-quickjs', er
packages/backend-defaults/src/ai/code-mode.ts:86              runtime.runFork(Effect.logError('[ai] stopping a code mode program failed', {error})),
packages/plugins/whiteboard/src/whiteboard-collection.ts:97            Effect.catch((failure) => Effect.logError(`the ${table} rows could not be loaded`, failur
packages/plugins/whiteboard/src/whiteboard-collection.ts:102              Effect.catch((failure) => Effect.logError(`a ${table} change could not be applied`, fa
packages/plugins/whiteboard/src/change-feed.ts:44        return Effect.logWarning('a change event did not match its schema', parsed.error.message).pipe(Effect.a
packages/plugins/whiteboard/src/change-feed.ts:80        Effect.tapError((failure) => Effect.logWarning('the change feed could not be read; retrying', failure))
packages/plugins/whiteboard/src/change-feed.ts:111          Effect.catch((stopped) => Effect.logWarning('the change events stopped; reloading the tables', stopp
packages/plugins/whiteboard/src/svg-convert.ts:191          Effect.logError('svg path subpath skipped', error).pipe(
packages/plugins/whiteboard/src/svg-convert.ts:192            Effect.annotateLogs({plugin: 'whiteboard', element: node.id || node.tagName}),
packages/plugins/whiteboard/src/island.tsx:79        Effect.logError('the excalidraw canvas failed to mount', error).pipe(
packages/plugins/whiteboard/src/island.tsx:80          Effect.annotateLogs({plugin: 'whiteboard', surface: 'canvas'}),
packages/plugins/whiteboard/src/drain.ts:35            Effect.catchCause((cause) => Effect.logError(`claiming ${label} failed`, cause).pipe(Effect.as(false))),
packages/plugins/whiteboard/src/drain.ts:44            Effect.catchCause((cause) => Effect.logError(`running ${label} failed`, cause)),
packages/plugins/whiteboard/src/drain.ts:52          Effect.tapError((failure) => Effect.logWarning(`removing ${label} failed; retrying`, failure)),
packages/backend-defaults/src/ai/run-guard.ts:57        guard.runtime.runFork(Effect.logError('[ai] closing the adapter stream failed', {error}))
packages/backend-defaults/src/ai/run-guard.ts:67          Effect.logWarning('[ai] the adapter stream did not close in time', {closeMs: guard.closeMs}),
packages/plugins/whiteboard/src/island-model.ts:149          Effect.logError(`the failure of pending ${row.kind} ${row.id} could not be answered`, replyError),
packages/plugins/whiteboard/src/island-model.ts:160          Effect.logError(`draining pending ${row.kind} ${row.id} failed`, failure).pipe(
packages/plugins/whiteboard/src/island-model.ts:194        Effect.tapError((failure) => Effect.logError(`committing pending ${row.id} failed`, failure)),
packages/plugins/whiteboard/src/island-model.ts:221            Effect.logError('canvas_export render failed', failure).pipe(
packages/backend-defaults/src/core/tool/plugin/ui-agent.ts:300          .pipe(Effect.catchCause((cause) => Effect.logWarning('[agent] cancelling a widget call f
packages/backend-defaults/src/core/tool/plugin/ui-agent.ts:375            Effect.logInfo('[agent] tool call').pipe(
packages/backend-defaults/src/core/tool/plugin/ui-agent.ts:376              Effect.annotateLogs({
packages/backend-defaults/src/core/tool/plugin/ui-agent.ts:387            Effect.logInfo('[agent] tool call').pipe(
packages/backend-defaults/src/core/tool/plugin/ui-agent.ts:388              Effect.annotateLogs({
packages/backend-defaults/src/core/tool/plugin/ui-agent.ts:477        Effect.catchCause((cause) => Effect.logWarning('[agent] stopped following browser tabs', c
packages/backend-defaults/src/core/tool/plugin/ui-agent.ts:490        Effect.catchCause((cause) => Effect.logWarning('[agent] stopped following deleted sessions
packages/backend-defaults/src/core/tool/plugin/ui-agent.ts:506          Effect.catchCause((cause) => Effect.logWarning('[agent] stopped following session turns'
packages/backend-defaults/src/ai/tool-bridge-server.ts:196        runtime.runFork(Effect.logError('[ai] the tool bridge request failed', {error}))
packages/backend-defaults/src/core/ripgrep/binary.ts:145            yield* Effect.logInfo('downloading ripgrep', {url})
packages/backend-defaults/src/code-mode-job.ts:149        Effect.logWarning('A Code Mode program could not store its row at engine stop', cause),
packages/backend-defaults/src/code-mode-job.ts:269          Effect.catchCause((cause) => Effect.logWarning(`Code Mode script ${id} could not save its row`, caus
packages/backend-defaults/src/code-mode-job.ts:343            Effect.catchCause((cause) => Effect.logWarning(`Code Mode script ${id} could not reach its session
packages/backend-defaults/src/core/history/history.ts:140          yield* Effect.logDebug('[history] cleanup deleted the widget histories unseen for the retenti
packages/backend-defaults/src/core/history/history.ts:141            Effect.annotateLogs({retentionMinutes: retention.totalMinutes, cutoff, deleted: deleted.len
packages/backend-defaults/src/core/history/history.ts:145            Effect.logWarning('[history] the cleanup of the widget histories failed').pipe(Effect.annot
packages/backend-defaults/src/engine/sessions/session-rows.ts:691            Effect.logError('[core] a row failed its schema and is left out of the listing', {w
packages/backend-defaults/src/engine/app.ts:171      runtime.runFork(Effect.logError('[core] the model list could not be saved', {path, error}))
packages/backend-defaults/src/engine/app.ts:207          : Effect.logError('[core] the model list could not be refreshed', {harness: adapter.id, error}),
packages/backend-defaults/src/engine/app.ts:391        deps.runtime.runFork(Effect.logError('[core] unhandled route error', {path: c.req.path, error}))
packages/backend-defaults/src/engine/app.ts:416          onError: (message) => deps.runtime.runFork(Effect.logError(message)),
packages/backend-defaults/src/engine/app.ts:602            Effect.logWarning('[core] the model listing did not end when the engine stopped; closing without it',
packages/backend-defaults/src/engine/app.ts:618          Effect.logError('conciv: the home could not be opened; stored credentials are unavailable', {
packages/backend-defaults/src/engine/app.ts:635          earlyRuntime.runFork(Effect.logError('[core] cleanup after a failed start failed', {failure})),
packages/backend-defaults/src/engine/app.ts:677      pluginHost.runFork(Effect.logError('[core] the experimental.idle hook failed', {sessionId, runId, error}))
packages/backend-defaults/src/engine/app.ts:681          Effect.logError('[core] recording the experimental.idle failure failed', {
packages/backend-defaults/src/engine/app.ts:694          pluginHost.runFork(Effect.logError('[core] publishing the start of a run failed', {sessionId, error})),
packages/backend-defaults/src/engine/app.ts:704            Effect.logError('[core] publishing how the run ended failed', {sessionId, runId: run.runId, error}),
packages/backend-defaults/src/engine/app.ts:736          pluginHost.runFork(Effect.logError('[core] the session inbox could not be read', {sessionId, error}))
packages/backend-defaults/src/engine/app.ts:746          pluginHost.runFork(Effect.logError('[core] the session inbox could not wake', {sessionId, error})),
packages/backend-defaults/src/engine/app.ts:854        Effect.logError('[core] a plugin tool is left out: a built-in capability already has that name', {name}),
packages/backend-defaults/src/engine/app.ts:860          Effect.logError('[core] a tool is left out of the tool list', {
packages/backend-defaults/src/engine/app.ts:903          Effect.logError('[core] the permission ask failed', {sessionId, error: Cause.squash(asked.cause)}),
packages/backend-defaults/src/engine/app.ts:1171          yield* Effect.logInfo('conciv: the engine started').pipe(
packages/backend-defaults/src/engine/app.ts:1172            Effect.annotateLogs({engineId, harness: harness.id, cwd: opts.cwd}),
packages/backend-defaults/src/engine/app.ts:1178          earlyRuntime.runFork(Effect.logError('[core] disposing after a failed start also failed', {failure})),
packages/backend-defaults/src/engine/app.ts:1204                    Effect.catchDefect((error) => Effect.logError('[core] a log settings listener failed', {erro
packages/backend-defaults/src/engine/app.ts:1217      runtime.runFork(Effect.logError('[core] the empty session row sweep failed', {error})),
packages/backend-defaults/src/backend-defaults.ts:138            Effect.logError('[conciv] recording the activity of a session failed', {sessionId: threadId, er
packages/backend-defaults/src/backend-defaults.ts:247            Effect.logError('[chat] the run that delivers the session inbox failed', {sessionId, runId, err
packages/backend-defaults/src/backend-defaults.ts:352          deps.runtime.runFork(Effect.logError('[chat] reading the active run for a new subscriber failed',
packages/backend-defaults/src/backend-defaults.ts:359          deps.runtime.runFork(Effect.logError('[chat] waking a session for its inbox failed', {sessionId,
packages/backend-defaults/src/engine/sessions/session-search.ts:132          Effect.logError('[core] indexing the sessions for search failed, a later search ret
packages/backend-defaults/src/engine/sessions/session-search.ts:175            Effect.logError('[core] the search index and its session list disagree', {
packages/backend-defaults/src/engine/sessions/session-search.ts:185            Effect.logError('[core] indexing the sessions for search failed, a later search r
packages/backend-defaults/src/engine/sessions/session-search.ts:215            Effect.logError(
packages/backend-defaults/src/engine/sessions/session-search.ts:273            deps.runtime.runFork(Effect.logError('[core] the session search index worker did
packages/backend-defaults/src/engine/sessions/session-search.ts:332      runtime.runFork(Effect.logError('[core] the session search index worker failed', {error
packages/backend-defaults/src/core/config/plugin/skill.ts:96              yield* Effect.logDebug('skill file skipped', {
packages/backend-defaults/src/core/config/plugin/skill.ts:106        yield* Effect.logDebug('skill source loaded', {
packages/backend-defaults/src/core/config/plugin/skill.ts:125            yield* Effect.logInfo('skills rescanned', {
packages/logs-query/src/logs.ts:102      Effect.andThen(Effect.logDebug('[logs] rows the where could not evaluate do not match')),
packages/logs-query/src/logs.ts:103      Effect.annotateLogs({skipped, error: code}),
packages/backend-defaults/src/core/image/photon.ts:111              return Effect.logWarning('photon worker unavailable, resizing images on the main thread', {
packages/backend-defaults/src/engine/settings/settings-storage.ts:117        Effect.logWarning('[core] a settings file is unreadable, starting empty until the n
packages/backend-defaults/src/engine/settings/settings-storage.ts:180      runtime.runFork(Effect.logError('[core] writing a settings file failed', {key, error}
packages/backend-defaults/src/transcript.ts:115          Effect.logError('[chat] reading the transcript of a native session failed', {nativeId: native.nativeId,
packages/backend-defaults/src/core/tab/tab.ts:60              Effect.catchCause((cause) => Effect.logWarning(`Browser tab ${tabId} could not be closed`, cause))
packages/backend-defaults/src/core/tab/tab.ts:175            yield* Effect.logInfo('Browser tab refused').pipe(
packages/backend-defaults/src/core/tab/tab.ts:176              Effect.annotateLogs({sessionId, tabId: tabId ?? null, reason: refused.code}),
packages/backend-defaults/src/core/tab/tab.ts:180          yield* Effect.logDebug('Browser tab resolved').pipe(
packages/backend-defaults/src/core/tab/tab.ts:181            Effect.annotateLogs({sessionId, tabId: chosen.id, reason: tabId === undefined ? 'first listed' : 'n
packages/backend-defaults/src/engine/runtime/core-runtime.ts:74      runtime.runFork(Effect.logError('[core] reading what a new subscriber missed failed', {erro
packages/backend-defaults/src/engine/start.ts:150              Effect.catch((error) => Effect.logError('conciv: a bundler change listener failed', {error})),
packages/backend-defaults/src/engine/start.ts:215      Effect.logWarning(
packages/backend-defaults/src/engine/start.ts:217      ).pipe(Effect.annotateLogs({preferred, port: serving.port, url: `http://127.0.0.1:${serving.port}`})),
packages/backend-defaults/src/engine/start.ts:253      runtime.runFork(Effect.logError('conciv: cleanup after a failed start also failed', {failure}))
packages/backend-defaults/src/engine/start.ts:269        Effect.logError('conciv: engine not registered for outside agents', {engineId: row.id, error: home.erro
packages/backend-defaults/src/engine/start.ts:276      runtime.runFork(Effect.logError('conciv: engine not registered for outside agents', {engineId: row.id, er
packages/backend-defaults/src/engine/start.ts:280      runtime.runFork(Effect.logError('conciv: checking registered engines failed', {error})),
packages/backend-defaults/src/engine/start.ts:286        runtime.runFork(Effect.logError('conciv: engine row not retired', {engineId: row.id, error}))
packages/backend-defaults/src/engine/start.ts:484        made.pluginHost.runFork(Effect.logError('conciv: failed to remove the dev endpoint file', {endpointDir,
packages/backend-defaults/src/engine/runtime/permission-cards.ts:47    return Effect.logWarning(
packages/backend-defaults/src/engine/runtime/permission-cards.ts:49    ).pipe(Effect.annotateLogs({sessionId}), Effect.as(NO_PLUGIN_TOOLS))
packages/backend-defaults/src/engine/runtime/permission-rows.ts:74          Effect.logError('[core] the permission row could not be saved').pipe(
packages/backend-defaults/src/engine/runtime/permission-rows.ts:75            Effect.annotateLogs({event: event.type, error: error instanceof Error ? error.mess
packages/backend-defaults/src/engine/runtime/permission-rows.ts:79          Effect.logError('[core] the permission row could not be shown').pipe(
packages/backend-defaults/src/engine/runtime/permission-rows.ts:80            Effect.annotateLogs({event: event.type, error: defect instanceof Error ? defect.me
packages/backend-defaults/src/engine/runtime/servers-source.ts:84        Effect.logError('[core] the conciv home folder could not be watched').pipe(Effect.annot
packages/backend-defaults/src/engine/runtime/servers-source.ts:147            Effect.logError('[core] the conciv engines could not be listed').pipe(
packages/backend-defaults/src/engine/runtime/servers-source.ts:148              Effect.annotateLogs({home: input.home, error: errorText(error.cause)}),
packages/backend-defaults/src/core/filesystem/search.ts:191            if (created) yield* Effect.logWarning('failed to initialize fff', {error: current.result.
packages/backend-defaults/test/it/observability.it.test.ts:100          Effect.logError('engine failed', {failure: new Error('sent by ada@example.com')}).pipe(
packages/backend-defaults/test/it/observability.it.test.ts:101            Effect.andThen(Effect.logWarning('looped', {loop, visits: {first: office, second: offi
packages/backend-defaults/test/it/observability.it.test.ts:103              Effect.logError(
packages/backend-defaults/test/it/observability.it.test.ts:112              Effect.logError('retries failed', {request: {attempts: [new Error('retry for ada@exa
packages/backend-defaults/test/it/observability.it.test.ts:115              Effect.logError('sign-in refused').pipe(
packages/backend-defaults/test/it/observability.it.test.ts:116                Effect.annotateLogs({request: {password: 'hunter2', owner: 'ada@example.com'}}),
packages/backend-defaults/test/it/observability.it.test.ts:123          Effect.logWarning('inside a traced step').pipe(Effect.withSpan('traced step')),
packages/backend-defaults/test/it/otlp.it.test.ts:70          await Effect.logInfo('after the fallback').pipe(Effect.provide(Observability.layer({endpoint: '://
packages/backend-defaults/src/engine/runtime/observability.ts:43          Effect.logError("[core] the plugin host's folders could not be made, using the fallbac
packages/backend-defaults/src/engine/runtime/observability.ts:44            Effect.annotateLogs({home, fallback, cause: Cause.pretty(cause)}),
```

## Effect Logger and log References use (11)

```
packages/publish/src/log.ts:65    const evlog = Logger.make((options) => {
packages/publish/src/log.ts:73      Logger.layer([evlog], {mergeWithExisting: false}),
packages/publish/src/log.ts:74      Layer.succeed(References.MinimumLogLevel, 'All'),
packages/errors/src/effect-log.ts:62      ...options.fiber.getRef(References.CurrentLogAnnotations),
packages/errors/src/effect-log.ts:70    return Logger.make((options) => {
packages/errors/src/effect-log.ts:78      Logger.layer([evlogLogger(fields, write)], {mergeWithExisting: false}),
packages/errors/src/effect-log.ts:79      Layer.succeed(References.MinimumLogLevel, 'All'),
packages/backend-app-api/src/core/plugin.ts:190              Context.add(References.MinimumLogLevel, Context.get(context, References.MinimumLogLevel)),
packages/backend-defaults/test/it/app.it.test.ts:31          Effect.provide(Logger.layer([Logger.make(({message}) => logged.push(message))])),
packages/backend-defaults/test/unit/run-guard.unit.test.ts:104            Effect.runSync(effect.pipe(Effect.provide(Logger.layer([Logger.make(({message}) => log
packages/backend-defaults/test/unit/harness-menu.unit.test.ts:39          Stream.toAsyncIterableEffect(streamHarnessMenu(harnesses)).pipe(Effect.provide(Logger.
```

## evlog's global log, initLogger, createLogger, createRequestLogger imports (67)

```
packages/react/src/react.ts:1  import {log} from 'evlog'
packages/solid/src/solid.ts:1  import {log} from 'evlog'
packages/app/src/native-entry.ts:1  import {log} from 'evlog'
packages/app/src/global-entry.ts:1  import {log} from 'evlog'
packages/app/src/mount-impl.tsx:1  import {log} from 'evlog'
packages/client/src/plugin/rpc.ts:1  import {log} from 'evlog'
packages/ui-kit-chat/src/behaviors/composer-draft-storage.ts:1  import {log} from 'evlog'
packages/solid-diffs/src/highlighter.ts:1  import {log} from 'evlog'
packages/frontend-app-api/src/persistence/persist.ts:1  import {log} from 'evlog'
packages/frontend-app-api/src/persistence/storage.ts:1  import {log} from 'evlog'
packages/client/src/settings/settings.ts:1  import {log} from 'evlog'
packages/frontend-app-api/src/plugin/render.tsx:1  import {log} from 'evlog'
packages/frontend-app-api/src/plugin/dialog-stack.tsx:1  import {log} from 'evlog'
packages/storage-history/src/history-persist.ts:2  import {log} from 'evlog'
packages/frontend-app-api/src/plugin/startup.ts:1  import {log} from 'evlog'
packages/frontend-app-api/src/plugin/stores.ts:1  import {log} from 'evlog'
packages/frontend-app-api/src/plugin/enable-state.ts:1  import {log} from 'evlog'
packages/frontend-app-api/src/plugin/bundle-source.ts:1  import {log, type EvlogError} from 'evlog'
packages/frontend-app-api/src/plugin/plugins.tsx:1  import {log} from 'evlog'
packages/solid-streamdown/src/streamdown.tsx:1  import {log} from 'evlog'
packages/frontend-app-api/src/plugin/host.tsx:1  import {log} from 'evlog'
packages/ui-kit-chat/src/primitives/composer/composer-handlers.tsx:1  import {log} from 'evlog'
packages/frontend-app-api/src/plugin/manager.ts:1  import {log} from 'evlog'
packages/frontend-app-api/src/plugin/located.ts:1  import {log} from 'evlog'
packages/frontend-app-api/src/plugin/hmr.tsx:1  import {log} from 'evlog'
packages/ui-kit-system/src/agent/marks.ts:1  import {log} from 'evlog'
packages/ui-kit-chat/src/styled/composer.tsx:1  import {log} from 'evlog'
packages/frontend-defaults/src/data/app-data.ts:1  import {log} from 'evlog'
packages/frontend-defaults/src/drive/drive.ts:1  import {log} from 'evlog'
packages/unplugin/src/unplugin.ts:1  import {log} from 'evlog'
packages/errors/src/effect-log.ts:2  import {log, type LogLevel} from 'evlog'
packages/unplugin/src/core/bin-shim.ts:1  import {log} from 'evlog'
packages/frontend-defaults/src/lib/color-scheme.ts:1  import {log} from 'evlog'
packages/ui-kit-system/src/machines/run-action.ts:1  import {log} from 'evlog'
packages/backend-defaults/src/util/observability/log-settings.ts:3  import {createLogger, isLevelEnabled, type DrainContext, type LogLevel, type WideEvent} from
packages/frontend-defaults/src/router.tsx:2  import {log} from 'evlog'
packages/frontend-defaults/src/agent/ui-agent.tsx:1  import {EvlogError, log} from 'evlog'
packages/frontend-defaults/src/frontend-defaults.tsx:1  import {log} from 'evlog'
packages/frontend-defaults/src/runtime/persistence/session-storage.ts:1  import {log} from 'evlog'
packages/frontend-defaults/src/runtime/persistence/leaving-copy.ts:1  import {log} from 'evlog'
packages/frontend-defaults/test/e2e/settings.e2e.test.tsx:5  import {log} from 'evlog'
packages/frontend-defaults/src/runtime/persistence/drafts.ts:1  import {log} from 'evlog'
packages/frontend-defaults/src/runtime/plugin/mounted-session.ts:1  import {log} from 'evlog'
packages/frontend-defaults/src/runtime/plugin/host-apis.tsx:1  import {log} from 'evlog'
packages/frontend-defaults/src/runtime/browser-tab/tab-claim.ts:1  import {log} from 'evlog'
packages/frontend-defaults/src/runtime/browser-tab/open-browser-tab.ts:1  import {log} from 'evlog'
packages/frontend-defaults/src/routes/panel._authed.$sessionId.tsx:1  import {log} from 'evlog'
packages/frontend-defaults/src/shell/plugin-surfaces.tsx:1  import {log} from 'evlog'
packages/frontend-defaults/src/shell/notice-context.tsx:1  import {log} from 'evlog'
packages/frontend-defaults/src/app/start-session.ts:1  import {log} from 'evlog'
packages/frontend-defaults/src/app/engine-login.tsx:1  import {log} from 'evlog'
packages/unplugin/src/core/vite.ts:1  import {log, type EvlogError} from 'evlog'
packages/frontend-defaults/src/app/live-sessions.ts:1  import {log} from 'evlog'
packages/publish/src/log.ts:2  import {initLogger, log} from 'evlog'
packages/frontend-defaults/src/pane/deleted-session-panel.tsx:1  import {log} from 'evlog'
packages/frontend-defaults/src/pane/plugin-composer-pills.tsx:1  import {log} from 'evlog'
packages/frontend-defaults/src/pane/chat-pane.tsx:1  import {log} from 'evlog'
packages/cli/src/hub.ts:3  import {log} from 'evlog'
packages/cli/src/engine-read.ts:1  import {log} from 'evlog'
packages/frontend-defaults/src/pane/composer-input-adapter.tsx:1  import {log} from 'evlog'
packages/frontend-defaults/src/pane/trigger-sources.ts:1  import {log} from 'evlog'
packages/frontend-plugin-api/src/scope.ts:1  import {log} from 'evlog'
packages/frontend-defaults/src/pane/draft-storage.ts:1  import {log} from 'evlog'
packages/frontend-plugin-api/test/unit/scope.unit.test.ts:1  import {initLogger} from 'evlog'
packages/unplugin/src/core/widget-start.ts:3  import {log} from 'evlog'
packages/harness/src/codex/models.ts:1  import {log} from 'evlog'
packages/preact/src/preact.ts:1  import {log} from 'evlog'
```

## evlog logging subpaths and @orpc/evlog imports (13)

```
packages/client/src/log/widget-log.ts:3  import {createDrainPipeline} from 'evlog/pipeline'
packages/serve/src/rpc.ts:8  import {EvlogHandlerPlugin, getEvlogLogger, type EvlogLoggerContext} from '@orpc/evlog'
packages/serve/src/rpc.ts:10  import type {BaseEvlogOptions} from 'evlog/toolkit'
packages/errors/src/observability.ts:9  import {initLog, log as consoleLog} from 'evlog/client'
packages/logs-query/src/logs.ts:3  import {EvlogLogger} from 'evlog/effect'
packages/backend-defaults/src/util/observability/log-settings.ts:4  import {redactEvent, resolveRedactConfig, runEnrichAndDrain, type BaseEvlogOptions} from 'ev
packages/backend-defaults/src/util/observability/otlp.ts:3  import {createOTLPDrain} from 'evlog/otlp'
packages/backend-defaults/src/util/observability/otlp.ts:4  import {createDrainPipeline} from 'evlog/pipeline'
packages/backend-defaults/src/util/observability/log-store.ts:3  import {createDrainPipeline} from 'evlog/pipeline'
packages/backend-defaults/src/engine/api/rpc/logs.ts:2  import {getEvlogLogger} from '@orpc/evlog'
packages/backend-defaults/src/engine/api/rpc/mount.ts:4  import {getEvlogLogger, type EvlogLoggerContext} from '@orpc/evlog'
packages/backend-defaults/src/engine/api/rpc/mount.ts:27  import {EvlogLogger} from 'evlog/effect'
packages/backend-defaults/src/engine/runtime/observability.ts:8  import {loggerLayer} from 'evlog/effect'
```

## Bare Effect.run* in engine-process packages (work outside any unit) (109)

```
packages/backend-defaults/src/engine/config.ts:113    const env = Effect.runSync(EnvFallbacksConfig.parse(configProvider))
packages/harness/src/_shared/optional-config.ts:4    return Effect.runSync(Config.option(Config.String(name)).pipe(Config.map(Option.getOrUndefined)).parse(prov
packages/plugins/tanstack/src/devtools-panel.tsx:68    const announced = Effect.runSync(SubscriptionRef.make<Announced>({}))
packages/plugins/tanstack/src/devtools-panel.tsx:183    const found = Effect.runSync(SubscriptionRef.make<T | null>(null))
packages/plugins/tanstack/src/devtools-panel.tsx:188      {otherwise: () => Effect.runSync(SubscriptionRef.set(found, null))},
packages/plugins/tanstack/src/solid-runtime.ts:15    onCleanup(() => void Effect.runFork(Scope.close(scope, Exit.void)))
packages/plugins/tanstack/src/solid-runtime.ts:16    Effect.runSync(Effect.forkIn(Scope.provide(effect, scope), scope))
packages/plugins/tanstack/src/solid-runtime.ts:21      const fiber = Effect.runFork(
packages/plugins/tanstack/src/solid-runtime.ts:24      return () => void Effect.runFork(Fiber.interrupt(fiber))
packages/plugins/tanstack/src/devtools-flight.ts:101    const state = Effect.runSync(SubscriptionRef.make(FlightMachine.initial))
packages/plugins/tanstack/src/devtools-flight.ts:102    const announced = Effect.runSync(SubscriptionRef.make<Announced>([]))
packages/plugins/tanstack/src/devtools-flight.ts:103    const inbox = Effect.runSync(Queue.unbounded<FlightMachine.Event>())
packages/plugins/page/src/operations.ts:117    return Effect.runPromise(
packages/plugins/page/src/operations.ts:164      return Effect.runPromise(
packages/plugins/page/src/operations.ts:168    return Effect.runPromise(
packages/plugins/page/src/operations.ts:802    const consoleBuf = Effect.runSync(consoleBuffer(window).pipe(Scope.provide(scope)))
packages/plugins/page/src/operations.ts:806    Effect.runSync(
packages/plugins/page/src/operations.ts:811    const frameConsole = Effect.runSync(
packages/plugins/page/src/operations.ts:829    void Effect.runFork(resolvePage(root()).pipe(Effect.flatMap(capturedConsole), Effect.ignore))
packages/plugins/page/src/operations.ts:833      (event) => void Effect.runFork(rootFrameLoad(root(), event).pipe(Effect.flatMap(capturedConsole), Effect.ignore
packages/plugins/page/src/operations.ts:858        () => Effect.runPromise(snapdom),
packages/plugins/page/src/operations.ts:885      return Effect.runPromise(
packages/plugins/page/src/operations.ts:897      Effect.runSync(Scope.close(scope, Exit.void))
packages/plugins/page/src/operations.ts:1166    return (timeoutMs) => Effect.runPromise(wait(timeoutMs))
packages/plugins/page/src/highlight.tsx:111      const result = await Effect.runPromise(openSource(opener, hovered.host))
packages/backend-defaults/src/engine/api/mcp.ts:138    const [directTools, leftOut] = Effect.runSync(Effect.partition(catalog.direct, directTool))
packages/plugins/page/src/renderer.tsx:91          const answering = Effect.runFork(
packages/plugins/page/src/renderer.tsx:95          onCleanup(() => void Effect.runFork(Fiber.interrupt(answering)))
packages/plugins/page/src/capture.ts:42    return Effect.runSync(
packages/plugins/page/src/capture.ts:51      Effect.runPromise(
packages/plugins/recorder/src/solid-runtime.ts:31      () => void Effect.runFork(Effect.forkIn(Scope.close(scope, Exit.void), runtime.scope, {startImmediately:
packages/backend-defaults/src/engine/lib/engine-env.ts:48    return Effect.runPromise(effect.pipe(Effect.provideService(ConfigProvider.ConfigProvider, provider)
packages/harness/src/init/claude/init.ts:10    return Effect.runSync(ClaudeConfigDirConfig.parse(provider ?? ConfigProvider.fromEnv({preserveEmptyStrings: true}
packages/backend-defaults/src/engine/sessions/session-rows.ts:90    const rows = await Effect.runPromise(db.select(sessionColumns).from(sessions).where(eq(sessi
packages/backend-defaults/src/engine/sessions/session-rows.ts:95    const row = await Effect.runPromise(db.select(sessionColumns).from(sessions).where(eq(sessio
packages/backend-defaults/src/engine/sessions/session-rows.ts:100    const rows = await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:123    const born = await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:173    await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:201    const rows = await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:245    await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:251    await Effect.runPromise(db.update(sessions).set({deletedAt: null, updatedAt: Date.now()}).w
packages/backend-defaults/src/engine/sessions/session-rows.ts:255    await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:261    await Effect.runPromise(db.update(sessions).set({metadata, updatedAt: Date.now()}).where(eq
packages/backend-defaults/src/engine/sessions/session-rows.ts:287    const rows = await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:309    await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:321    await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:358    await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:457    const newest = await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:485    const rows = await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:567    const rows = await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:596    const found = await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-rows.ts:608    const ownerRows = await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-search.ts:90    const indexedChanges = Effect.runSync(PubSub.unbounded<SessionsChange>())
packages/backend-defaults/src/engine/sessions/session-search.ts:383    const rows = await Effect.runPromise(
packages/backend-app-api/src/core/filesystem/watcher.ts:237                  Effect.runFork(Effect.logError('watcher callback failed', {path: directory, error})
packages/backend-app-api/src/core/filesystem/watcher.ts:266                unsubscribe: () => Effect.runPromise(Scope.close(scope, Exit.void)),
packages/backend-app-api/src/core/filesystem/watcher.ts:296      if (error) Effect.runFork(Effect.logError('watcher callback failed', {error}))
packages/backend-app-api/src/core/filesystem/watcher.ts:299          Effect.runFork(Effect.logError('failed to unsubscribe', {directory, error: unsubscribeError
packages/backend-app-api/src/core/filesystem/watcher.ts:313            .catch((error: unknown) => Effect.runFork(Effect.logError('failed to unsubscribe', {direc
packages/backend-app-api/src/core/integration.ts:153      const readEnv = (name: string) => Effect.runSync(Config.option(Config.Redacted(name)).parse(env).pipe(
packages/backend-defaults/src/engine/sessions/session-actions.ts:46    await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-actions.ts:76    await Effect.runPromise(
packages/backend-defaults/src/engine/sessions/session-actions.ts:94    const draftFailures = await Effect.runPromise(
packages/backend-defaults/src/approvals.ts:54      return Effect.runPromise(
packages/backend-defaults/src/approvals.ts:81        const value = await Effect.runPromise(
packages/backend-defaults/src/engine/start.ts:187    return Effect.runPromise(
packages/backend-defaults/src/ai/chat-server.ts:553    return Effect.runPromise(Effect.promise(() => work).pipe(Effect.raceFirst(waitForAbort(signal))))
packages/backend-defaults/src/backend-defaults.ts:203      const runs = await Effect.runPromise(
packages/backend-defaults/src/backend-defaults.ts:259      const marked = await Effect.runPromise(
packages/backend-defaults/src/engine/runtime/core-runtime.ts:38            async () => [...(await deps.plane.catchUp(id)), ...(await Effect.runPromise(deps.outs
packages/backend-defaults/src/engine/runtime/core-runtime.ts:51            return {ok: true, stopped: await Effect.runPromise(deps.outsideCalls.stop(id, outside
packages/backend-defaults/src/db/read-model.ts:7    const rows = await Effect.runPromise(db.select({model: sessions.model}).from(sessions).where(eq(sessions.id,
packages/backend-defaults/src/ai/chat-stores.ts:83      const rows = await Effect.runPromise(db.select().from(chatRuns).where(eq(chatRuns.runId, runId)).limit(1
packages/backend-defaults/src/ai/chat-stores.ts:88      const rows = await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:99        const newest = await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:107      const rows = await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:117      const rows = await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:138      const rows = await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:162      const rows = await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:176          const changed = await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:201          await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:221          await Effect.runPromise(db.update(chatRuns).set(set).where(eq(chatRuns.runId, runId)))
packages/backend-defaults/src/ai/chat-stores.ts:224          const rows = await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:236          const rows = await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:242          (await Effect.runPromise(db.select().from(chatRuns).where(eq(chatRuns.runId, runId)).get())) !== un
packages/backend-defaults/src/ai/chat-stores.ts:244          const rows = await Effect.runPromise(db.select().from(chatRuns).where(eq(chatRuns.status, 'running'
packages/backend-defaults/src/ai/chat-stores.ts:248          const rows = await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:265          const rows = await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:276          await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:303          const rows = await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:310          await Effect.runPromise(
packages/backend-defaults/src/ai/chat-stores.ts:318          await Effect.runPromise(db.delete(chatMetadata).where(metadataAt(namespace, key)))
packages/backend-defaults/src/stores.ts:60    const rows = await Effect.runPromise(
packages/backend-defaults/src/stores.ts:68    await Effect.runPromise(
packages/backend-defaults/src/util/observability/log-store.ts:167          onDropped: (events) => Effect.runSync(Ref.update(dropped, (count) => count + events.l
packages/backend-defaults/src/code-mode.ts:389      search: (input) => Effect.runPromise(decode(input).pipe(Effect.flatMap(searchTool.execute))),
packages/backend-defaults/src/code-mode.ts:461    return Effect.runSync(Effect.partition(tools, (tool) => sandboxWrapper(tool.name).pipe(Effect.as(tool))))[0]
packages/backend-defaults/src/code-mode.ts:470    const [sandboxed, unbound] = Effect.runSync(Effect.partition(candidates, wrapped))
packages/backend-defaults/src/code-mode.ts:501    return Effect.runSync(Effect.partition(capabilities, readableSchemas))
packages/backend-defaults/src/engine/runtime/servers-source.ts:131          Effect.runSync(
packages/backend-defaults/src/engine/app.ts:314    await Effect.runPromise(db.update(sessions).set({usage, updatedAt: Date.now()}).where(eq(sessions.id, session
packages/backend-defaults/src/engine/app.ts:626    const dbScope = Effect.runSync(Scope.make())
packages/backend-defaults/src/engine/app.ts:627    const closeDb = () => Effect.runPromise(Scope.close(dbScope, Exit.void))
packages/backend-defaults/src/engine/app.ts:640      Effect.runPromise(openDb(opts.cfg.stateRoot).pipe(Scope.provide(dbScope))),
packages/plugins/whiteboard/src/svg-convert.ts:190        Effect.runSync(
packages/plugins/design/src/page/mirror.ts:41          Effect.runSync(
packages/plugins/whiteboard/src/solid-runtime.tsx:35      () => void Effect.runFork(Effect.forkIn(Scope.close(scope, Exit.void), runtime.scope, {startImmediatel
packages/plugins/design/src/page/capture.ts:80    return Effect.runPromise(loadedPng(info))
packages/backend-app-api/src/core/form.ts:325    return Effect.runSync(
```

## console.* in product code (not tests, not build scripts) (21)

```
apps/site/src/lib/mount-docs-demo.ts:8      onFailure: (error) => console.error('conciv docs demo did not start', error),
apps/site/playground-shell/play-script.ts:307          if (!run.aborted) console.error('[playground] the scripted answer could not be clicked', error)
apps/site/playground-shell/play-script.ts:356          if (!signal.aborted) console.error('[playground] the scripted run could not be followed', error)
apps/site/src/lib/og-render.server.ts:46      console.error('Failed to generate OG image', error)
apps/site/playground-shell/start-playground.ts:141      .catch((error: unknown) => console.error('[playground] the widget did not get ready', error))
apps/site/playground-shell/start-playground.ts:157        engine.play().catch((error: unknown) => console.error('[playground] the script stopped', error))
apps/site/src/lib/mount-live-widget.ts:33      command.catch((error: unknown) => console.error('conciv panel did not follow ?try', error))
apps/site/src/lib/mount-live-widget.ts:41      .catch((error: unknown) => console.error('conciv try param could not be cleared', error))
apps/site/src/lib/mount-live-widget.ts:98      console.error('conciv live widget mount failed', error)
packages/cli/src/run.ts:41        console.log(printHelp(result))
packages/cli/src/run.ts:45        console.log(printVersion(result))
packages/publish/src/node-floor.ts:30  console.log(JSON.stringify({created: created.sessionId, sessions: page.sessions.map((session) => session.id)}))
packages/publish/src/cli.ts:144      for (const note of await assertTestsWithinBudget(cwd)) console.log(note)
packages/publish/src/cli.ts:261      console.log(`npm has this checkout's version of all ${published.length} published packages`)
packages/publish/src/cli.ts:715        console.log(
packages/publish/src/cli.ts:719          console.log(`dry run: skipping tag lookup and push for ${MIRROR_REPOSITORY}`)
packages/publish/src/cli.ts:737      console.log(`conciv-swift ${sdkVersion} already tagged on ${MIRROR_REPOSITORY} and identical; nothing to publish`)
packages/publish/src/cli.ts:741    console.log(`published conciv-swift ${sdkVersion} to ${MIRROR_REPOSITORY}`)
packages/skills/src/cli.ts:11    console.log(report)
packages/skills/src/cli.ts:13    console.error(report)
packages/backend-defaults/src/ai/code-mode.ts:141  - Use \`console.log()\` for debugging (logs are captured)
```
