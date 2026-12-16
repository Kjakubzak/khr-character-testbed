# KHR_character debug module

A self-contained inspector for any three.js app that loads glTF with the KHR_character loader plugins in
`src/khr-character/`. It reads only the GLTFLoader result (`gltf.parser.json` and the runtime objects the plugins
put in `gltf.userData`), mounts its DOM into a container you give it, and scopes every style rule under a
`.khrdbg-` class. It imports nothing from the viewer.

## What it shows

Every row carries one class, with the same words, colours and shapes in every KHR_character tool
(`tokens.json`, version `khr-debug-tokens/1`, Okabe-Ito palette):

| Badge | Meaning | Shape |
|---|---|---|
| `FILE` | In the file, verbatim | circle |
| `SPEC-CALC` | A value the spec defines as a formula of the file and stated inputs | dashed circle |
| `THREE.JS` | Made by three.js or the loader plugins | square |
| `POLICY` | Chosen by the host app where the spec leaves it open | triangle |
| `✖ SPEC` | A broken spec MUST in file data, from a tested table citing the spec line | octagon |
| `⚠ THREE.JS` | A tool warning (load refusals, ignored data) | outlined square |

Tabs: **Policy** (host and loader choices, each with its code location), **File** (designation, extensions,
animation partition, verbatim root objects, node and primitive hints), **Diag** (spec checks, captured load
messages re-tagged by who decided, runtime facts), **Expr** (drivers with u and v bars, the suppression graph with
live `v = u·(1 − clamp(Σ))` lines, the mapping fan-out with `mappedNative`, and one expression's channels down to
morph index, glTF extras name and three.js influence). Click a legend chip to dim every other class.

`summarizeFile(json)` builds the FILE and SPEC-CALC sections of the shared `khr-character-semantics/1` snapshot
(`khr-character-semantics-1.schema.json`); its output equals the reference goldens in `tests/fixtures/semantics/`.

## Attach it

```ts
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KHRCharacterExpressionLoaderPlugin } from './khr-character/expressions/KHRCharacterExpressionLoaderPlugin';
import { captureConsole, createKHRCharacterDebug } from './khr-character/debug';

const loader = new GLTFLoader();
loader.register((parser) => new KHRCharacterExpressionLoaderPlugin(parser)); // and the other KHR_character plugins
const { result: gltf, messages, error } = await captureConsole(() => loader.loadAsync(url));

const debug = createKHRCharacterDebug({ container: myPanelElement, gltf, scene, camera, messages, loadError: error });
// in the render loop:
debug.update(deltaSeconds);
```

Create it only when the user asks for it; until then nothing is built.

## API

`createKHRCharacterDebug(options)` returns `{ element, legendElement, enabled, update(dt), setEnabled(on),
setHidden(hidden), setLayers(cls | null), showTab(id), setSource(source), dispose() }`.

| Option | Purpose |
|---|---|
| `container` | Element the inspector drawer fills (required) |
| `legendContainer` | Element for the legend strip; defaults to `container` |
| `gltf`, `json` | The loaded result, or the raw glTF JSON when the load was refused |
| `fileName`, `sha256` | Shown and written into the summary; file names only, never paths |
| `messages`, `loadError` | Output of `captureConsole()` around the load |
| `scene`, `camera` | Where overlays are drawn and which camera the host renders with |
| `hostPolicies` | The host's own choices as `{ setting, value, ref: { file, keyword }, specRef }` rows |
| `messageRules` | Extra `{ pattern, cls, summary, specRef }` rules, e.g. to tag the host's warnings as `POLICY` |
| `facts` | Runtime facts (device limits) shown as `THREE.JS` rows |
| `topics` | Tabs to open first (`policy`, `file`, `diagnostics`, `expressions`) |
| `onDriverModeChange` | Called with `'mapped'` when the Expr tab drives a mapping set and `'direct'` when it hands back, so the host can disable its own sliders |
| `legendHint` | Key help shown in the legend |

Pure exports: `summarizeFile`, `animationPartition`, `fileChecks`, `classifyLoadMessage`, `captureConsole`,
`largestMorphTargetCount`, `libraryPolicyRows`, `cameraHintDisplayName`, `nodeHintDisplayName`,
`primitiveHintDisplayName`, `suppressionTerms`, `suppressionGraph`, `mappingFanOut`, `compositionClass`,
`movedComponents`, `legendItems`, `badgeText`, `DEBUG_TOKENS`.
