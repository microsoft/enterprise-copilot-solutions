import { readFileSync, writeFileSync } from 'node:fs';
import { webLightTheme } from '@fluentui/tokens';
const tokens = readFileSync('ui-src/tokens.txt', 'utf8').trim().split(/\s+/).map(t => t.slice(2));
const card = '0 0 2px rgba(0,0,0,0.12), 0 1px 2px rgba(0,0,0,0.14)';
const unknown = [];
function color(k) {
  const v = (x) => `var(--cp-${x})`;
  if (k === 'colorBackgroundOverlay') return v('overlay');
  if (/^colorStrokeFocus1/.test(k)) return v('surface');
  if (/^colorStrokeFocus2/.test(k)) return v('accent');
  if (/^color(Subtle|Transparent)Background(Hover|Pressed|Selected)/.test(k)) return v('surface-soft');
  if (/^color(Subtle|Transparent)(Background|Stroke)/.test(k)) return 'transparent';
  if (/^colorBrandBackground2/.test(k)) return v('accent-soft');
  if (/^color(Brand|CompoundBrand)Background(Hover|Pressed|Selected)/.test(k)) return v('accent-hover');
  if (/^color(Brand|CompoundBrand)Background/.test(k)) return v('accent');
  if (/^colorBrandForegroundLink/.test(k) || /Link(Hover|Pressed|Selected)?$/.test(k)) return v('link');
  if (/^color(Brand|CompoundBrand)(Foreground|Stroke)/.test(k)) return v('accent');
  if (/^colorNeutralForeground(OnBrand|Inverted|StaticInverted)/.test(k)) return v('accent-fg');
  if (/^colorNeutralForeground.*Brand/.test(k)) return v('accent');
  if (/^colorNeutralForeground(1|2(Hover|Pressed|Selected))/.test(k)) return v('text');
  if (/^colorNeutralForeground2/.test(k)) return v('text-muted');
  if (/^colorNeutralForeground(3|4|Disabled)/.test(k)) return v('text-soft');
  if (/^colorNeutralBackground(1|Inverted)(Hover|Pressed|Selected)?$/.test(k) && !/Inverted/.test(k)) return /Hover|Pressed|Selected/.test(k) ? v('surface-soft') : v('surface');
  if (/^colorNeutralBackgroundInverted/.test(k)) return v('text');
  if (/^colorNeutralBackground/.test(k)) return v('surface-soft');
  if (/^colorNeutralStroke1$/.test(k) || /^colorNeutralStrokeAccessible$/.test(k)) return v('border-strong');
  if (/^colorNeutralStroke(1|Accessible)(Hover|Pressed|Selected)/.test(k)) return v('text-muted');
  if (/^colorNeutralStroke/.test(k) || /^colorNeutral(Stencil|Shadow)/.test(k)) return v('border');
  if (/^colorScrollbar/.test(k)) return v('border-strong');
  const pal = /^colorPalette(Red|Green|Yellow|DarkOrange|Orange|Marigold|Berry|Cranberry)(Background|Border|Foreground)(\d)/.exec(k);
  if (pal) {
    if (pal[2] === 'Background' && (pal[3] === '1' || pal[3] === '2')) return v('surface-soft');
    return v({ Red: 'danger', Cranberry: 'danger', Berry: 'accent', Green: 'success' }[pal[1]] ?? 'warning');
  }
  unknown.push(k);
  return v('text');
}
const lines = [];
for (const k of tokens) {
  if (k === 'dialog' || k === 'icon' || !(k in webLightTheme)) { if (!(k in webLightTheme)) unknown.push('(non-token) ' + k); continue; }
  if (k.startsWith('color')) lines.push(`  --${k}: ${color(k)};`);
  else if (/^shadow(2|4|8)(Brand)?$/.test(k)) lines.push(`  --${k}: ${card};`);
  else if (k.startsWith('shadow')) lines.push(`  --${k}: var(--cp-shadow);`);
  else if (k === 'fontFamilyBase') lines.push(`  --${k}: "Segoe UI", Aptos, Calibri, -apple-system, BlinkMacSystemFont, sans-serif;`);
  else if (k === 'fontFamilyMonospace') lines.push(`  --${k}: Consolas, "Courier New", Courier, monospace;`);
  else if (k === 'borderRadiusMedium' || k === 'borderRadiusLarge') lines.push(`  --${k}: .625rem;`);
  else if (k === 'borderRadiusXLarge') lines.push(`  --${k}: 16px;`);
  else lines.push(`  --${k}: ${webLightTheme[k]};`);
}
writeFileSync('ui-src/tokens.css', `/* Tokens Fluent UI 2 : couleurs reliées aux variables --cp-*, dimensions issues de @fluentui/tokens (webLightTheme). */\n:root {\n${lines.join('\n')}\n}\n`);
console.log(lines.length, 'tokens; à revoir:', unknown.join(', ') || 'aucun');
