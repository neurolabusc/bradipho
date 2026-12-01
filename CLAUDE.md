# BraDiPho NiiVue viewer

Static Vite + TypeScript site showing BraDiPho brain surfaces, annotations and tracts with NiiVue. App code is in `src/main.ts`, data in `public/data/`.

- `bun install`, `bun run dev`, `bun run build` (type check, then Vite build). There is no test suite.
- See [audit_response.md](audit_response.md) for audit decisions and open items. Read it before revisiting a design choice.

## Data
- Each specimen's `index.json` lists its epochs, annotations and tracts. `bytes` is the exact size of a surface `.mz3` or a `.trx`; annotation files are not counted. Update it after recompressing.
- 35 small annotation `.mz3` files keep their original gzip because `libdeflate-gzip -12` made them larger.
- The conversion script is not in this repo: it is `scripts/convert.py` in the separate `bradipho2` working folder. Its output is not recompressed, and its `bytes` values describe that output.

## NiiVue (checked in 1.0.0-rc.249)
- `addMesh()` logs load errors and does not throw. Check that the new surface was added before removing the old one. `loadTracts` removes the old tracts first on purpose.
- `reinitializeView()` destroys the current view before trying the new backend, so `false` can mean there is no renderer. Some early checks, such as missing WebGPU support, return `false` with the view intact.
- Meshes blend in order, so the surface must come after the tracts.
- An empty `groupColors` shows every streamline, so `applyBundles` hides the mesh instead.
- Shader: defaults to `harmonics` (in rc.249, not in rc.245). [Update command](README.md#update-niivue).

## App rules
- Scene changes go through `enqueue()`, which runs them one at a time and merges waiting requests for the same task. Only the light background setting bypasses it.
- `loadSpecimen` loads the surface before the tracts, so a failed tract download does not leave the scene empty.
- Controls in `index.html` need `autocomplete="off"`, or Back restores values that do not match the scene.

## Deployment
- **Pushing to `main` publishes the site and data publicly. Get the owner's explicit approval first.**
- GitHub Pages is enabled with GitHub Actions as the source: https://neurolabusc.github.io/bradipho/
- GitHub Actions uploads a Pages artifact instead of using a `gh-pages` branch, so the roughly 219 MB of data is not stored in git twice.
- Vite uses `base: './'` so the site works from a subpath.

## Licensing
- The root `LICENSE.md` and `THIRD_PARTY_NOTICES.md` are current; the notices include Laurent Petit's authorization to release the AG tracts. Copies in `bradipho2` are out of date: do not copy them here.
- Do not edit the license wording without the owner.
