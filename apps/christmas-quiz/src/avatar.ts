import type { AvatarLook } from './shared/protocol';

export const SKIN_COLORS = ['#f0c7a0', '#e0b089', '#c68642', '#8d5524'];
export const HAIR_COLORS = ['#4a2f1b', '#1a1a1a', '#c9a227', '#e8e8e8', '#c23b2e'];
export const TOP_COLORS = ['#c23b2e', '#1f4d3a', '#2b6cb0', '#f0e6d2', '#7b3f9a'];
export const BOTTOM_COLORS = ['#1f4d3a', '#2c3e50', '#5c4033', '#1a1a2e'];
export const HATS = ['none', 'santa', 'beanie', 'crown', 'earmuffs'] as const;
export const ACCESSORIES = ['none', 'scarf', 'glasses', 'bells', 'candy'] as const;

export function renderAvatarSvg(look: AvatarLook, size = 120): string {
  const hat = look.hat;
  const acc = look.accessory;
  return `
<svg viewBox="0 0 120 160" width="${size}" height="${size * 1.33}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  ${hat === 'santa' ? `<path d="M35 48 L60 10 L85 48 Z" fill="#c23b2e"/><circle cx="60" cy="12" r="6" fill="#f5f5f5"/>` : ''}
  ${hat === 'beanie' ? `<ellipse cx="60" cy="42" rx="28" ry="16" fill="#2b6cb0"/>` : ''}
  ${hat === 'crown' ? `<path d="M40 48 L48 28 L60 40 L72 28 L80 48 Z" fill="#e2b007"/>` : ''}
  ${hat === 'earmuffs' ? `<circle cx="34" cy="58" r="10" fill="#c23b2e"/><circle cx="86" cy="58" r="10" fill="#c23b2e"/><path d="M34 52 Q60 30 86 52" stroke="#c23b2e" stroke-width="6" fill="none"/>` : ''}
  <ellipse cx="60" cy="38" rx="26" ry="14" fill="${look.hair}"/>
  <circle cx="60" cy="62" r="28" fill="${look.skin}"/>
  <circle cx="50" cy="60" r="3" fill="#222"/><circle cx="70" cy="60" r="3" fill="#222"/>
  <path d="M52 72 Q60 78 68 72" stroke="#a65" stroke-width="2" fill="none"/>
  <rect x="38" y="90" width="44" height="40" rx="10" fill="${look.top}"/>
  <rect x="40" y="128" width="16" height="28" rx="6" fill="${look.bottom}"/>
  <rect x="64" y="128" width="16" height="28" rx="6" fill="${look.bottom}"/>
  ${acc === 'scarf' ? `<path d="M40 92 Q60 110 80 92" stroke="#1f4d3a" stroke-width="8" fill="none"/>` : ''}
  ${acc === 'glasses' ? `<rect x="42" y="54" width="16" height="12" rx="2" fill="none" stroke="#222" stroke-width="2"/><rect x="62" y="54" width="16" height="12" rx="2" fill="none" stroke="#222" stroke-width="2"/><path d="M58 60 H62" stroke="#222" stroke-width="2"/>` : ''}
  ${acc === 'bells' ? `<circle cx="60" cy="100" r="6" fill="#e2b007"/>` : ''}
  ${acc === 'candy' ? `<rect x="86" y="100" width="8" height="24" rx="3" fill="#f5f5f5"/><path d="M86 104 H94 M86 112 H94 M86 120 H94" stroke="#c23b2e" stroke-width="2"/>` : ''}
</svg>`;
}
