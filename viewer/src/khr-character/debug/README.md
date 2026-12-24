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
| `n/a`, `HOST-DEFINED` | Absent or ignored; left to the host by a cited spec line (folded behind `+2` in the legend) | none |

One deviation from the tokens: white text on the token vermillion `#D55E00` is about 3.9:1, so the `✖ SPEC` badge is
filled with `#B84A00` (5.2:1, bold) and keeps `#D55E00` as its border; the token colour stays the class identity.

Tabs: **Policy** (host and loader choices, each with its code location), **File** (designation, extensions,
animation partition, verbatim root objects, node and primitive hints), **Diag** (spec checks, captured load
messages re-tagged by who decided, runtime facts), **Expr** (drivers with u and v bars, the suppression graph with
live `v = u·(1 − clamp(Σ))` lines, the mapping fan-out with `mappedNative`, and one expression's channels down to
morph index, glTF extras name and three.js influence), **Skel** (each mapping set's role → node table, the objects
three.js made, the host's retarget choices, skin joints with no role) and **Cam** (every camera hint with its file
projection, the three.js binding, an audit of `camera` vs `node.camera`, the subject point and the recommended
`default_view`; while the host's retarget plays a clip, each clip bone → role → node → object → track). Viewport
overlays draw role dots with segments to the nearest mapped ancestor; each hint's file projection at its initial frame
with its subject point; a FILE label on every node that carries KHR data; the meshes, joints and texture slots the
selected expression drives; and rings on the roles the retarget drives (grey dashed on roles it skips). Labels nearest
the camera win: a label that would overlap one already shown is left out (its dot stays), and at most 24 show at once.
Click a legend chip to dim every other class.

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
setHidden(hidden), setLayers(cls | null), showTab(id), setOverlay(name, on), setRetargetActivity(activity | null), setCamera(camera), setSource(source), notifyOrbit(), dispose() }`. Pass the camera you render with to `setCamera` when it changes (rings face it and labels are placed as seen through it). Call `notifyOrbit()` whenever the host returns to its own camera, so a Cam-tab look-through banner clears.

| Option | Purpose |
|---|---|
| `container` | Element the inspector drawer fills (required) |
| `legendContainer` | Element for the legend strip; defaults to `container` |
| `gltf`, `json` | The loaded result, or the raw glTF JSON when the load was refused |
| `fileName`, `sha256` | Shown and written into the summary; file names only, never paths |
| `messages`, `loadError` | Output of `captureConsole()` around the load |
| `scene`, `camera` | Where overlays are drawn and which camera the host renders with |
| `labelLayer` | Overlay labels (File labels, role labels, binding and frustum labels) are `CSS2DObject`s and need a `CSS2DRenderer`. A host that renders its scene with one leaves this out. Otherwise pass an element laid over the canvas, and the module creates, sizes and owns a `CSS2DRenderer` there |
| `hostPolicies` | The host's own choices as `{ setting, value, ref: { file, keyword }, specRef }` rows |
| `messageRules` | Extra `{ pattern, cls, summary, specRef, source: { file, keyword } }` rules, e.g. to tag the host's warnings as `POLICY`; `source` names the file that prints the message (no line numbers, which would go stale) |
| `facts` | Runtime facts (device limits) shown as `THREE.JS` rows |
| `topics` | Tabs and overlays to open first (`policy`, `file`, `diagnostics`, `expressions`, `skeleton`, `cameras`) |
| `onLookThrough`, `onBackToOrbit` | Let the Cam tab render through a hint; the host decides fitting, near/far and orbit |
| `onFrameHints` | Called with world points (each hint, its frustum outline and subject point) when the user asks to frame all hints; the host fits its own camera |
| `retarget` | The host's retarget adapter `{ setId, skipped, required, label, restFromTPose }` for the Skel tab |
| `retargetActivity` | What the adapter plays now, `{ clip, sourceBones, tracks: [{ bone, track }] }`; later changes go through `setRetargetActivity` |
| `overlays` | `{ cameras, skeleton, fileLabels, bindings, retarget }` overlays to start with (`topics` turns on a tab's own) |
| `onOverlayChange` | Told when an overlay is switched from inside the inspector |
| `onDriverModeChange` | Called with `'mapped'` when the Expr tab drives a mapping set and `'direct'` when it hands back, so the host can disable its own sliders |
| `legendHint` | Key help shown in the legend |

Pure exports: `summarizeFile`, `animationPartition`, `fileChecks`, `classifyLoadMessage`, `captureConsole`,
`largestMorphTargetCount`, `libraryPolicyRows`, `cameraHintDisplayName`, `nodeHintDisplayName`,
`primitiveHintDisplayName`, `suppressionTerms`, `suppressionGraph`, `mappingFanOut`, `compositionClass`,
`movedComponents`, `cameraHintAudit`, `recommendedDefaultView`, `describeProjection`, `frustumOutline`,
`isStandardCameraRole`, `nearestMappedAncestors`, `unmappedSkinJoints`, `retargetRows`, `retargetChain`,
`fileLabelTargets`, `placeLabels`, `classifyBindingTarget`, `legendItems`, `badgeText`,
`DEBUG_TOKENS`.
