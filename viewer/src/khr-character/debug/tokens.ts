import tokens from './tokens.json' with { type: 'json' };

export const DEBUG_TOKENS = tokens;
export const DEBUG_TOKENS_VERSION: string = tokens.version;

/**
 * White on the token vermillion (#D55E00) is about 3.9:1, under WCAG AA for small text. The ✖ SPEC badge keeps
 * the token colour as its border (its identity) and fills with a darker vermillion that reaches 5.2:1.
 */
export const VIOLATION_BADGE = { background: '#B84A00', text: '#FFFFFF', border: tokens.classes.violation.fill } as const;

export type DebugClass = keyof typeof tokens.classes;
export type DebugTool = keyof typeof tokens.toolTags;
export const DEBUG_CLASSES = Object.keys(tokens.classes).filter((cls) => cls !== 'credit') as DebugClass[];

export interface LegendItem { cls: DebugClass; badge: string; legend: string; shape: string; line: string; fill: string; text: string }

/** Badge words for a class; the tool-made and tool-warning classes carry the tool's tag. */
export function badgeText(cls: DebugClass, tool: DebugTool = 'three.js', detail?: string): string {
  const style: { badge: string; glyph?: string } = tokens.classes[cls];
  const tag = tokens.toolTags[tool];
  const base = cls === 'derived' ? tag : cls === 'warning' ? `${style.glyph} ${tag}` : cls === 'violation' ? `${style.glyph} ${style.badge}` : style.badge;
  return detail ? `${base} ${detail}` : base;
}

export function legendText(cls: DebugClass, tool: DebugTool = 'three.js'): string {
  if (cls === 'derived') return (tokens.toolLegends as Record<string, string>)[tool] ?? `Made by ${tool}`;
  if (cls === 'policy') return (tokens.policyLegends as Record<string, string>)[tool] ?? tokens.classes.policy.legend;
  if (cls === 'warning') return `${tool} says ...`;
  if (cls === 'host') return tokens.classes.host.legend.replace('{ref}', 'the spec');
  return tokens.classes[cls].legend;
}

export const legendItems = (tool: DebugTool = 'three.js'): LegendItem[] => DEBUG_CLASSES.map((cls) => {
  const style = tokens.classes[cls];
  return { cls, badge: badgeText(cls, tool), legend: legendText(cls, tool), shape: style.shape, line: style.line, fill: style.fill, text: style.text };
});
