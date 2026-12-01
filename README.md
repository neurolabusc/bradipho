# BraDiPho NiiVue viewer

[NiiVue](https://niivue.com) viewer for the [BraDiPho](https://bradipho.eu) dataset, inspired by the [original web viewer](https://bradipho.eu/2-3d-visualizer-r.html).

## Development

You can launch a locally-served hot reloadable live demo for interactive development.

```
bun install
bun run dev
```

## Update NiiVue

NiiVue is pinned to an exact version. To change it, replace the version below (currently installed) with the new one.

```
bun add --exact @niivue/niivue@1.0.0-rc.249
```

## Data

Mesh data is provided as [compressed mz3 files](https://github.com/neurolabusc/surf-ice/tree/master/mz3). Tractography data is provided in the [compressed trx format](https://github.com/tee-ar-ex/trx-spec).
