/** A choice the host (or this library on the host's behalf) made where the spec leaves it open. */
export interface PolicyRow { setting: string; value: string; ref: { file: string; keyword: string }; specRef?: string }

const MANAGER = 'khr-character/expressions/KHRCharacterExpressionManager.ts';

/** Choices built into the KHR_character loader plugins of this repository; paths are relative to src/. */
export const libraryPolicyRows = (): PolicyRow[] => [
  { setting: 'Expression arbitration', value: 'mapped inputs replace the direct native vector', ref: { file: MANAGER, keyword: 'Host arbitration policy' }, specRef: 'MP:95' },
  { setting: 'Rotation composition', value: 'each change pre-multiplied in ascending entry order (approximately additive, JT:96)', ref: { file: MANAGER, keyword: 'delta = s * n^-1, pre-multiplied' }, specRef: 'JT:96' },
  { setting: 'Scale composition', value: 'b + Σ(s − n) per component; follows the SHOULD in JT:98 / TT:111', ref: { file: MANAGER, keyword: "c.kind === 'scale'" }, specRef: 'JT:98' },
  { setting: 'Boolean / integer composition', value: 'highest active entry index wins', ref: { file: MANAGER, keyword: 'highest active serialized entry' }, specRef: 'EX:243-247' },
  { setting: 'Application to the scene', value: 'results applied onto the live base each frame, base restored before other writers', ref: { file: MANAGER, keyword: 'Restore last host base' }, specRef: 'EX:264' },
  { setting: 'Custom suppression types', value: 'contribute 0 (no companion extension supported)', ref: { file: MANAGER, keyword: 'A custom type contributes 0' }, specRef: 'SU:116' },
];
