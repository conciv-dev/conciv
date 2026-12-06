---
'@conciv/backend-app-api': patch
'@conciv/backend-defaults': patch
'@conciv/errors': patch
---

The plugin host loads in a browser: it runs on Effect's `FileSystem` and `Path` services, and Node appears only in the engine's assembly. API changes in `@conciv/backend-app-api`: `FSUtil.scan` is removed (use `FileSystem.glob`); `FSUtil.contains(path, parent, child)` takes the `Path` service; `FSUtil.layer` needs `FileSystem` and `Path`, and `Global.layerWith` needs `FileSystem`; `EffectFlock.layer(owner)` takes the process's `{pid, hostname}` and needs `Path`, and `EffectFlock.layerMemory` locks per key in memory; `Skill.prepare(fs, path, skill, files)` and `Skill.toModelOutput(skill, directory, files)`; `PluginHost.make` needs `Path`; `Hash.fast` and the unused Promise `Flock` are removed. `@conciv/errors` drops `filesystem.LOCK_GLOBAL_MISSING` and `filesystem.LOCK_ABORTED`, which only the Promise `Flock` threw.
