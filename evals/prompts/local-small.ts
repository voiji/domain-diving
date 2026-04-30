// Small-tier (3-7B) local prompt — uses TIER_CONFIG.small from lib/names.
import { buildLocalPrompt } from '../../src/lib/names';

interface Vars {
  idea: string;
  tlds?: string[];
  round?: number;
}

const DEFAULT_TLDS = ['com', 'io', 'ai', 'co', 'app', 'dev', 'xyz'];

export default function ({ vars }: { vars: Vars }): string {
  return buildLocalPrompt(vars.idea, [], vars.tlds ?? DEFAULT_TLDS, vars.round ?? 0, 'small');
}
