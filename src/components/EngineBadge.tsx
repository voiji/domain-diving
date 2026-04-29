import { Cpu, Cloud, Zap, Loader2 } from 'lucide-react';
import type { DeviceProfile } from 'llm-pick';
import { type EngineState, type IconKind, summarizeProfile } from '../lib/engine';

interface EngineBadgeProps {
  state: EngineState;
  label: string;
  icon: IconKind;
  profile: DeviceProfile | null;
}

export function EngineBadge({ state, label, icon, profile }: EngineBadgeProps) {
  const Icon = icon === 'zap' ? Zap : icon === 'cloud' ? Cloud : Cpu;
  const dim = state === 'detecting' || state === 'pending';
  const tooltip = profile ? `${label}\n${summarizeProfile(profile)}` : label;
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.25em] ${dim ? 'text-mute opacity-70' : 'text-ink'}`}
      title={tooltip}
    >
      <Icon size={11} />
      <span className="hidden sm:inline">{label}</span>
      {state === 'loading' && <Loader2 size={11} className="animate-spin ml-1" />}
    </span>
  );
}
