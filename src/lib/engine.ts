// Display helpers for the picker's Selection + DeviceProfile.
// Pure formatting — no React, no llm-pick mutation.

import type { DeviceProfile, Selection } from './picker';

export type IconKind = 'cpu' | 'cloud' | 'zap';
export type EngineState = 'detecting' | 'pending' | 'loading' | 'ready';

export function selectionLabel(sel: Selection | null): string {
  if (!sel) return 'Detecting…';
  if (sel.kind === 'cloud') return `${sel.model} · cloud`;
  switch (sel.adapterId) {
    case 'prompt-api':
      return 'Gemini Nano · built-in';
    case 'webllm':
      return `${sel.id.split('-Instruct-')[0]} · local`;
    case 'transformers':
    case 'transformers-js': {
      const stem = (sel.id.split('/').pop() ?? sel.id)
        .replace(/-ONNX.*$/i, '')
        .replace(/-instruct$/i, '');
      return `${stem} · local`;
    }
    default:
      return `${sel.adapterId} · ${sel.id}`;
  }
}

export function selectionIcon(sel: Selection | null): IconKind {
  if (!sel) return 'cpu';
  if (sel.kind === 'cloud') return 'cloud';
  if (sel.adapterId === 'prompt-api') return 'zap';
  return 'cpu';
}

export function summarizeProfile(p: DeviceProfile): string {
  const parts: string[] = [];
  parts.push(`${p.cores} cores`);
  if (p.deviceMemoryGB !== null) parts.push(`~${p.deviceMemoryGB}GB RAM`);
  if (p.hasGPU) {
    const mb = Math.round(p.gpuMaxBuffer / (1024 * 1024));
    const gpuLabel =
      `${p.gpuVendor || ''}${p.gpuArchitecture ? ` ${p.gpuArchitecture}` : ''}`.trim();
    parts.push(`GPU ${gpuLabel || 'yes'} (${mb}MB)`);
  } else parts.push('no GPU');
  if (p.isMobile) parts.push('mobile');
  if (p.saveData) parts.push('save-data on');
  parts.push(`net: ${p.effectiveType}`);
  if (p.storageQuotaGB !== null) parts.push(`~${Math.round(p.storageQuotaGB)}GB storage`);
  if (p.promptApiStatus) parts.push(`Prompt API: ${p.promptApiStatus}`);
  return parts.join(' · ');
}
