// Public entry of the reusable KHR_character debug module. It reads a GLTFLoader result (parser JSON plus the
// runtime objects the KHR_character loader plugins put in gltf.userData) and imports nothing from any host app.
export { DEBUG_TOKENS, DEBUG_TOKENS_VERSION, DEBUG_CLASSES, VIOLATION_BADGE, badgeText, legendText, legendItems } from './tokens.ts';
export type { DebugClass, DebugTool, LegendItem } from './tokens.ts';
export {
  SEMANTICS_SCHEMA, SPEC_REVISION, summarizeFile, sampleFeatures, animationPartition,
  cameraHintDisplayName, nodeHintDisplayName, primitiveHintDisplayName,
} from './semantics/fileSummary.ts';
export type { FileSummary, SampleFeatures, AnimationPartition, PartitionRow, CameraHintFacts, ExpressionFacts } from './semantics/fileSummary.ts';
export { parseGltfJson } from './semantics/gltfJson.ts';
export { fileChecks, largestMorphTargetCount } from './checks.ts';
export type { FileCheck } from './checks.ts';
export { LOADER_MESSAGE_RULES, captureConsole, classifyLoadMessage } from './diagnostics.ts';
export type { DiagnosticRow, LoadMessage, MessageRule } from './diagnostics.ts';
export { libraryPolicyRows } from './policy.ts';
export type { PolicyRow } from './policy.ts';
export { createKHRCharacterDebug } from './createKHRCharacterDebug.ts';
export type { KHRCharacterDebug, KHRCharacterDebugOptions, KHRCharacterDebugSource } from './createKHRCharacterDebug.ts';
export type { DebugFact, LookThroughView, OverlayName } from './panels/context.ts';
export { classifyBindingTarget, compositionClass, mappingFanOut, movedComponents, suppressionGraph, suppressionTerms } from './expressions.ts';
export type { BindingTarget, FanOut, FanOutRow, MappingSet, SuppressedTarget, SuppressionGraph, SuppressionSource, SuppressionTerm } from './expressions.ts';
export { STANDARD_CAMERA_ROLES, SUBJECT_DASHES, dashedSegments, labelStack, cameraHintAudit, describeProjection, frustumOutline, isStandardCameraRole, recommendedDefaultView } from './cameras.ts';
export { fileLabelTargets } from './labels.ts';
export { LABEL_GAP, MAX_LABELS, placeLabels } from './labelLayout.ts';
export type { LabelRect } from './labelLayout.ts';
export { nearestMappedAncestors, retargetChain, retargetRows, unmappedSkinJoints } from './skeleton.ts';
export type { RetargetActivity, RetargetChainRow, RetargetPolicy, RetargetRing, RetargetRow } from './skeleton.ts';
