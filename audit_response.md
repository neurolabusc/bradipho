# Audit response (2026-12-01)

## External review

| Item | Decision | Rationale |
|---|---|---|
| Failed replacement removes the surface | **Fix** | Reproduced. `addMesh()` logs load errors instead of throwing. `loadEpoch` now checks that the mesh count grew before removing the old surface. |
| Failed backend switch leaves no renderer | **Fix** | Reproduced. NiiVue destroys the view before initializing the new one. `applyBackend` now rebuilds the previous backend, or asks for a page reload if that fails. |
| Add a regression test for each | **Discuss** (deferred) | Both need a real browser and NiiVue. The repo has no tests, so this would add Playwright and a CI browser to a minimal static site. Mocking NiiVue would not catch its failure behavior. Both were checked before and after the fixes with a one-off Chrome script that is not in the repo. |

## Internal findings

| Item | Decision | Rationale |
|---|---|---|
| Back can restore control values that do not match the scene | **Fix** | `autocomplete="off"` on every control. |
| Failed tract download on a hemisphere switch blanks the brain | **Fix** | The surface now loads before the tracts. |
| Failed `index.json` cannot be retried by clicking the same side | **Fix** | Click and change share `loadSpecimen`, which only resets the view if that side is loaded. |
| Failed tract change leaves unusable bundle checkboxes | **Fix** | Tractography resets to None. The previous tracts are not kept. |
| Epoch label named the new epoch after a failed load | **Fix** | It is now set only after the new surface loads. |
| Inline `fetchJson`; merge a CSS rule; drop the Vite `target` and TypeScript `lib` settings | **Fix** | Less code. Vite's default target also adds the `-webkit-user-select` prefix Safari needs. |
| Remove `applyBundles()` from `loadTracts` | **Ignore** | A queued bundle change could then show every streamline with every box unchecked. |
| Drop `SPECIMENS`; shorten the build script | **Ignore** | Saves one line at most. |

No security issues were found.

## Second audit (NiiVue rc.249, `harmonics` and light background defaults)

The external review had no new actionable findings. It confirmed the fixes above on rc.249 and checked all 626 data files against the manifests.

| Item | Decision | Rationale |
|---|---|---|
| Glasser and Destrieux atlases and SLS data are missing from the notices | **Discuss** | Needs the owner: see Open. |
| Broken README links; outdated NiiVue version and Pages status in the docs | **Fix** | Added the update command and removed the compression link: no recompression procedure is documented. The NiiVue notes were rechecked by reading the rc.249 code, except the WebGPU blend state. |
| Split the workflow into build and deploy jobs | **Ignore** | The permissions are already only what Pages needs. Optional hardening. |
| Replace `vite.config.ts` with command-line flags | **Ignore** | A direct `vite build` would then use base `/` and break the Pages subpath. |
| Drop the `applyMesh` index check or `skipLibCheck` | **Ignore** | Saves one or two lines. The first adds a warning when no surface is loaded; the second lets a dependency's typings block deployment. |

Headless Chrome: defaults, annotations and tracts display correctly on WebGL2 and after switching to WebGPU. The built site also works from `/bradipho/`.

## Open

- `LICENSE.md` says CC BY-NC-SA 4.0 but also permits commercial use.
- `THIRD_PARTY_NOTICES.md`: on several paper links, the `https://doi.org/` part opens a different DOI. Desikan-Killiany has no source.
- `THIRD_PARTY_NOTICES.md` and `LICENSE.md` do not name the Glasser or Destrieux atlases, or SLS (`SLS.trx`, `manual_SLS_bundle`), which may be BraDiPho's own. All are in `public/data`. Their sources and terms were not checked.
- The app code has no license of its own.
- Not tested: Safari, Firefox, GitHub Pages deployment. If a surface fails during a hemisphere switch, tracts are not loaded; changing the epoch loads a surface.
- GitHub Pages is enabled with GitHub Actions as the source. The first deployment is still to be checked.
