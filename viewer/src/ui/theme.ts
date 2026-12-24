export interface PanelTokens {
  background: string; backgroundAlpha: number; surface: string; surfaceRaised: string; border: string;
  textPrimary: string; textSecondary: string; textMuted: string; accent: string; radius: number; rowHeight: number;
  fontSize: number; fontSizeSmall: number;
}

const rgba = (hex: string, alpha: number): string => {
  const value = parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
};

/** Viewer chrome variables (picker, footer, About), all derived from the token panel block. */
export function panelCssVariables(panel: PanelTokens): Record<string, string> {
  return {
    '--khr-bg': rgba(panel.background, panel.backgroundAlpha),
    '--khr-surface': panel.surface,
    '--khr-surface-raised': panel.surfaceRaised,
    '--khr-border': panel.border,
    '--khr-text': panel.textPrimary,
    '--khr-text-secondary': panel.textSecondary,
    '--khr-text-muted': panel.textMuted,
    '--khr-accent': panel.accent,
    '--khr-accent-soft': rgba(panel.accent, 0.16),
    '--khr-radius': `${panel.radius}px`,
    '--khr-row-height': `${panel.rowHeight}px`,
    '--khr-font-size': `${panel.fontSize}px`,
    '--khr-font-size-small': `${panel.fontSizeSmall}px`,
  };
}

/** lil-gui reads these custom properties on its root element. */
export function lilGuiVariables(panel: PanelTokens): Record<string, string> {
  return {
    '--background-color': panel.surface,
    '--text-color': panel.textPrimary,
    '--title-background-color': panel.surfaceRaised,
    '--title-text-color': panel.textPrimary,
    '--widget-color': panel.surfaceRaised,
    '--hover-color': panel.border,
    '--focus-color': panel.accent,
    '--number-color': panel.accent,
    '--string-color': panel.textSecondary,
    '--font-size': `${panel.fontSizeSmall + 1}px`,
    '--input-font-size': `${panel.fontSizeSmall + 1}px`,
    '--font-family': 'var(--khr-font)',
    '--font-family-mono': 'var(--khr-mono)',
    '--padding': '6px',
    '--spacing': '6px',
    '--widget-height': `${panel.rowHeight}px`,
    '--widget-border-radius': '4px',
    '--checkbox-size': '14px',
    '--scrollbar-width': '6px',
  };
}

export function applyVariables(element: HTMLElement, variables: Record<string, string>): void {
  for (const [name, value] of Object.entries(variables)) element.style.setProperty(name, value);
}
