import { Loader2 } from 'lucide-react';
import { EXTRA_TLDS, TLD_PRICE_USD } from '../lib/tlds';
import type { TldPicker as TldPickerApi } from '../hooks/use-tld-picker';

interface Props {
  tld: TldPickerApi;
  disabled: boolean;
}

export function TldPicker({ tld, disabled }: Props) {
  return (
    <div className="mt-6">
      <div className="flex items-center justify-between mb-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.3em] text-stone-500">Endings</span>
        <BulkActions tld={tld} disabled={disabled} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {tld.visible.map((t) => (
          <TldChip key={t} tld={t} on={tld.allowed.has(t)} disabled={disabled} onToggle={() => tld.toggle(t)} />
        ))}
        <button
          type="button"
          disabled={disabled}
          onClick={() => tld.setExpanded(!tld.expanded)}
          className="font-mono text-[11px] px-2.5 py-1 transition-colors hover:text-stone-900 text-stone-500 disabled:opacity-50"
          aria-expanded={tld.expanded}
        >
          {tld.expanded ? '− fewer' : `+ ${EXTRA_TLDS.length} more`}
        </button>
        <CustomTldInput tld={tld} disabled={disabled} />
      </div>
    </div>
  );
}

function BulkActions({ tld, disabled }: Props) {
  return (
    <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.25em] text-stone-400">
      <button
        type="button"
        onClick={() => tld.setAllowed(new Set(tld.visible))}
        disabled={disabled}
        className="hover:text-stone-900 transition-colors disabled:opacity-50"
      >
        all
      </button>
      <span className="text-stone-300">·</span>
      <button
        type="button"
        onClick={() => tld.setAllowed(new Set())}
        disabled={disabled}
        className="hover:text-stone-900 transition-colors disabled:opacity-50"
      >
        none
      </button>
      {tld.custom.size > 0 && (
        <>
          <span className="text-stone-300">·</span>
          <button
            type="button"
            onClick={tld.clearCustom}
            disabled={disabled}
            className="hover:text-stone-900 transition-colors disabled:opacity-50"
          >
            clear custom
          </button>
        </>
      )}
    </div>
  );
}

function TldChip({ tld, on, disabled, onToggle }: { tld: string; on: boolean; disabled: boolean; onToggle: () => void }) {
  const price = TLD_PRICE_USD[tld];
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      className={`font-mono text-[11px] px-2.5 py-1 border transition-all hover:-translate-y-0.5 disabled:opacity-50 disabled:hover:translate-y-0 ${
        on ? 'bg-ink text-paper border-ink' : 'bg-transparent text-ink border-ink/25'
      }`}
      aria-pressed={on}
      title={price !== undefined ? `.${tld} — ~$${price}/yr` : `.${tld}`}
    >
      .{tld}
    </button>
  );
}

function CustomTldInput({ tld, disabled }: Props) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        value={tld.customInput}
        onChange={(e) => tld.setCustomInput(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); tld.addCustom(); } }}
        placeholder=".de, .co.uk…"
        disabled={disabled || tld.customChecking}
        aria-label="Add custom TLD"
        aria-busy={tld.customChecking}
        className="font-mono text-[11px] px-2 py-1 bg-transparent text-ink border border-dashed border-ink/30 placeholder:text-stone-400 focus:outline-none focus:border-stone-900 transition-colors w-24 disabled:opacity-50"
      />
      {tld.customChecking && (
        <Loader2 size={12} className="animate-spin text-stone-500" aria-label="checking" />
      )}
    </span>
  );
}
