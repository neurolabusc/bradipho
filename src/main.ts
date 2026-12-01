import NiiVue, { SLICE_TYPE, type BackendType } from '@niivue/niivue'

type Detail = 'low' | 'full'
type MeshInfo = { faces: number; bytes: number }
type RGB = [number, number, number]
type Epoch = {
  id: string
  sourceBytes: number
  low: MeshInfo
  full: MeshInfo
  labels: Record<string, string[]> // annotation set -> layer file stems
}
type Tracts = { bytes: number; streamlines: number; colors: Record<string, RGB> } // bundle -> color
type Specimen = { id: string; hemisphere: string; epochs: Epoch[]; tracts: Record<string, Tracts> }

const SPECIMENS: Record<string, string> = { L: 'spc-02', R: 'spc-01' }
const DATA = `${import.meta.env.BASE_URL}data/`
const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const epochSlider = el<HTMLInputElement>('epoch')
const detailSelect = el<HTMLSelectElement>('detail')
const opacitySlider = el<HTMLInputElement>('opacity')
const shaderSelect = el<HTMLSelectElement>('shader')
const backendSelect = el<HTMLSelectElement>('backend')
const labelSetSelect = el<HTMLSelectElement>('labelSet')
const labelOpacitySlider = el<HTMLInputElement>('labelOpacity')
const tractSelect = el<HTMLSelectElement>('tractSet')
const lightCheck = el<HTMLInputElement>('lightBackground')
const benchButton = el<HTMLButtonElement>('bench')
const status = el('status')

const nv = new NiiVue({ backgroundColor: [1, 1, 1, 1], isDragDropEnabled: false })
let specimen: Specimen

// The scene holds at most one tract mesh followed by one brain surface.
// Meshes blend in order, so the surface must be last for tracts to show through it.
const surfaceIndex = () => nv.meshes.findIndex((m) => m.kind === 'mesh')
const tractIndex = () => nv.meshes.findIndex((m) => m.kind === 'tract')

const mb = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`

// Run changes one at a time. Requests for the same task made while it waits are
// merged, so dragging the epoch slider loads only the latest position.
const waiting = new Set<() => Promise<void>>()
let running = false
async function enqueue(task: () => Promise<void>) {
  waiting.add(task)
  if (running) return
  running = true
  for (const next of waiting) {
    waiting.delete(next)
    try {
      await next()
    } catch (error) {
      status.textContent = `Failed: ${error instanceof Error ? error.message : error}`
    }
  }
  running = false
}

// A list of checkboxes. Hidden names are kept when the items change, so choices
// survive an epoch change. Double-click toggles one item and sets the rest to
// the opposite.
function toggleList(id: string, items: () => { name: string; color: string }[], apply: () => Promise<void>) {
  const hidden = new Set<string>()
  const setShown = (name: string, isShown: boolean) => {
    if (isShown) hidden.delete(name)
    else hidden.add(name)
  }
  const render = () => {
    el(id).replaceChildren(
      ...items().map(({ name, color }) => {
        const box = document.createElement('input')
        box.type = 'checkbox'
        box.checked = !hidden.has(name)
        box.onchange = () => {
          setShown(name, box.checked)
          enqueue(apply)
        }
        const swatch = document.createElement('span')
        swatch.className = 'swatch'
        swatch.style.background = color
        const row = document.createElement('label')
        row.append(box, swatch, name)
        row.title = 'Double-click: toggle this, set the rest to the opposite'
        row.ondblclick = () => {
          // The two clicks have already cancelled out, so box.checked is the original state
          const isShown = !box.checked
          for (const item of items()) setShown(item.name, (item.name === name) === isShown)
          render()
          enqueue(apply)
        }
        return row
      }),
    )
  }
  el(`${id}All`).onclick = () => {
    const isAnyShown = items().some((item) => !hidden.has(item.name))
    for (const item of items()) setShown(item.name, !isAnyShown)
    render()
    enqueue(apply)
  }
  return { hidden, render }
}

type Label = { name: string; value: number; layer: number; color: string }

function shownLabels(): Label[] {
  return (nv.meshes[surfaceIndex()]?.layers ?? []).flatMap((layer, i) => {
    const table = layer.colormapLabel
    if (!table?.labels) return []
    const min = table.min ?? 0
    return table.labels.flatMap((name, k) => {
      const rgb = table.lut.slice(k * 4, k * 4 + 3)
      return name ? [{ name, value: k + min, layer: i, color: `rgb(${rgb.join()})` }] : []
    })
  })
}

async function applyLabels() {
  const index = surfaceIndex()
  const hidden = shownLabels().filter((l) => labels.hidden.has(l.name))
  const layers = nv.meshes[index]?.layers ?? []
  for (let i = 0; i < layers.length; i++) {
    const values = hidden.filter((l) => l.layer === i).map((l) => l.value)
    if (String(values) !== String(layers[i].hiddenLabels ?? [])) {
      await nv.setMeshLayerProperty(index, i, { hiddenLabels: values })
    }
  }
}

const bundleColors = () => Object.entries(specimen.tracts[tractSelect.value]?.colors ?? {})

const shownBundles = () =>
  Object.fromEntries(
    bundleColors()
      .filter(([name]) => !bundles.hidden.has(name))
      .map(([name, rgb]) => [name, [...rgb, 255] as [number, number, number, number]]),
  )

async function applyBundles() {
  const index = tractIndex()
  if (index < 0) return
  const groupColors = shownBundles()
  const visible = Object.keys(groupColors).length > 0
  // NiiVue draws every streamline when groupColors is empty, so hide the mesh instead
  if (visible) await nv.setTractOptions(index, { groupColors })
  await nv.setMesh(index, { visible })
}

const labels = toggleList('labels', shownLabels, applyLabels)
const bundles = toggleList(
  'bundles',
  () => bundleColors().map(([name, rgb]) => ({ name, color: `rgb(${rgb.join()})` })),
  applyBundles,
)

// Sagittal view of the dissected lateral side: the scans are open medially
function faceLateral() {
  nv.azimuth = specimen.hemisphere === 'L' ? 90 : 270
  nv.elevation = 0
}

async function loadSpecimen() {
  const side = document.querySelector<HTMLInputElement>('#hemisphere :checked')!.value
  // Clicking the loaded side resets the view; after a failed load, it retries
  if (side === specimen?.hemisphere) return faceLateral()
  const path = `${SPECIMENS[side]}/index.json`
  const response = await fetch(DATA + path)
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
  const next: Specimen = await response.json()
  await nv.removeAllMeshes()
  specimen = next
  epochSlider.max = String(specimen.epochs.length - 1)
  epochSlider.value = '0'
  const sets = [...new Set(specimen.epochs.flatMap((e) => Object.keys(e.labels)))].sort()
  labelSetSelect.replaceChildren(
    new Option('None', ''),
    ...sets.map((s) => new Option(s.replace(/_/g, ' '), s)),
  )
  const collection = tractSelect.value
  tractSelect.replaceChildren(
    new Option('None', ''),
    ...Object.entries(specimen.tracts).map(([name, t]) => new Option(`${name} (${mb(t.bytes)})`, name)),
  )
  tractSelect.value = collection in specimen.tracts ? collection : ''
  labels.hidden.clear()
  bundles.hidden.clear()
  labels.render()
  faceLateral()
  // Surface first, so a failed tract download does not leave the scene empty
  await loadEpoch()
  await loadTracts()
}

async function loadEpoch() {
  const epoch = specimen.epochs[Number(epochSlider.value)]
  const detail = detailSelect.value as Detail
  const info = epoch[detail]
  const set = labelSetSelect.value
  const stems = epoch.labels[set] ?? []
  const prefix = `${DATA}${specimen.id}/${epoch.id}_${detail}`
  status.textContent = `Loading ${mb(info.bytes)}…`
  const start = performance.now()
  // Add the new surface before removing the old one, so the tracts stay loaded
  const old = nv.meshes[surfaceIndex()]
  const count = nv.meshes.length
  await nv.addMesh({
    url: `${prefix}.mz3`,
    opacity: Number(opacitySlider.value),
    shaderType: shaderSelect.value,
    layers: stems.map((stem) => ({
      url: `${prefix}_${stem}.mz3`,
      opacity: Number(labelOpacitySlider.value),
      isHiddenLabelCulled: false,
    })),
  })
  // addMesh logs load errors instead of throwing
  if (nv.meshes.length === count) throw new Error(`could not read ${prefix}.mz3 or its annotations`)
  if (old) await nv.removeMesh(nv.meshes.indexOf(old))
  el('epochName').textContent = epoch.id
  const ms = Math.round(performance.now() - start)
  await applyLabels()
  labels.render()
  status.textContent =
    `Specimen ${specimen.id.slice(-2)} (${specimen.hemisphere}) epoch ${epoch.id}: ` +
    `${info.faces.toLocaleString()} triangles, ${mb(info.bytes)} ` +
    `(source PLY + JPG ${mb(epoch.sourceBytes)}), loaded in ${ms} ms` +
    (set && !stems.length ? ' · this epoch has no such annotation' : '')
}

async function loadTracts() {
  const old = tractIndex()
  if (old >= 0) await nv.removeMesh(old)
  const collection = tractSelect.value
  bundles.render()
  if (!collection) return
  const { bytes, streamlines } = specimen.tracts[collection]
  status.textContent = `Loading ${collection}, ${mb(bytes)}…`
  const start = performance.now()
  await nv.addMesh({
    url: `${DATA}${specimen.id}/${collection}.trx`,
    // 0.25 mm matches most of the source tubes; 3 sides keep large collections fast
    tractOptions: { fiberRadius: 0.25, fiberSides: 3, groupColors: shownBundles() },
  })
  if (tractIndex() < 0) {
    tractSelect.value = ''
    bundles.render()
    throw new Error(`could not read ${collection}.trx`)
  }
  const surface = nv.meshes[surfaceIndex()]
  if (surface) {
    await nv.removeMesh(surfaceIndex())
    await nv.addMesh(surface)
  }
  await applyBundles()
  const ms = Math.round(performance.now() - start)
  status.textContent =
    `${collection}: ${streamlines.toLocaleString()} streamlines, ${mb(bytes)}, loaded in ${ms} ms` +
    ' · lower Opacity to see bundles inside the brain'
}

async function applyMesh() {
  const index = surfaceIndex()
  if (index < 0) return
  await nv.setMesh(index, { opacity: Number(opacitySlider.value), shaderType: shaderSelect.value })
}

async function applyLabelOpacity() {
  const index = surfaceIndex()
  const count = nv.meshes[index]?.layers.length ?? 0
  for (let i = 0; i < count; i++) {
    await nv.setMeshLayerProperty(index, i, { opacity: Number(labelOpacitySlider.value) })
  }
}

async function applyBackend() {
  const previous = nv.backend ?? 'webgl2'
  if (await nv.reinitializeView({ backend: backendSelect.value as BackendType })) return
  // A failed switch destroys the renderer, so rebuild the previous one
  backendSelect.value = previous
  const isRestored = await nv.reinitializeView({ backend: previous })
  status.textContent = `Could not switch backend; ${isRestored ? `using ${previous}` : 'reload the page'}`
}

// Counts browser frame callbacks, which the display caps. It shows stutter, not
// how much GPU time is spare.
async function benchmark() {
  const frames = 180
  const nextFrame = () => new Promise<number>(requestAnimationFrame)
  const azimuth = nv.azimuth
  benchButton.disabled = true
  const start = await nextFrame()
  let end = start
  for (let i = 1; i <= frames; i++) {
    nv.azimuth = azimuth + (i * 360) / frames
    end = await nextFrame()
  }
  nv.azimuth = azimuth
  benchButton.disabled = false
  const faces = nv.meshes.reduce((sum, m) => sum + (m.visible === false ? 0 : m.indices.length / 3), 0)
  status.textContent =
    `${((frames * 1000) / (end - start)).toFixed(0)} frames/s (display-capped), ` +
    `${faces.toLocaleString()} triangles, ${nv.backend}`
}

el('hemisphere').onchange = () => enqueue(loadSpecimen)
// Clicking the selected side fires no change event
el('hemisphere').onclick = () => enqueue(loadSpecimen)
epochSlider.oninput = () => enqueue(loadEpoch)
detailSelect.onchange = () => enqueue(loadEpoch)
labelSetSelect.onchange = () => {
  labels.hidden.clear()
  enqueue(loadEpoch)
}
tractSelect.onchange = () => {
  bundles.hidden.clear()
  enqueue(loadTracts)
}
opacitySlider.oninput = () => enqueue(applyMesh)
shaderSelect.onchange = () => enqueue(applyMesh)
labelOpacitySlider.oninput = () => enqueue(applyLabelOpacity)
backendSelect.onchange = () => enqueue(applyBackend)
lightCheck.onchange = () => {
  nv.backgroundColor = lightCheck.checked ? [1, 1, 1, 1] : [0, 0, 0, 1]
}
benchButton.onclick = () => enqueue(benchmark)
el('aboutBtn').onclick = () => el<HTMLDialogElement>('about').showModal()

async function init() {
  await nv.attachToCanvas(el<HTMLCanvasElement>('gl'))
  nv.sliceType = SLICE_TYPE.RENDER
  nv.is3DCrosshairVisible = false
  nv.isLegendVisible = false // the side panel replaces it
  backendSelect.value = nv.backend ?? 'webgl2'
  shaderSelect.replaceChildren(...nv.meshShaders.map((s) => new Option(s)))
  shaderSelect.value = 'harmonics'
  await loadSpecimen()
}

enqueue(init)
