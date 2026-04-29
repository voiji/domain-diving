// Collapsible "check a specific domain" pill + expanded form + result rows.
// Visual language matches the rest of the page (paper, serif headlines, mono chrome).

import { useState } from 'react';
import { Plus, X, Loader2, Star, Copy } from 'lucide-react';
import { useAdHocCheck, type AdHocResult } from '../hooks/use-ad-hoc-check';
import { RegisterLink } from './CandidatesList';
import type { FavoritesApi } from '../hooks/use-favorites';

interface Props {
  allowed: Set<string>;
  favorites: FavoritesApi;
  onCopy: (domain: string) => void;
  copiedDomain: string | null;
  disabled?: boolean;
}

export function AdHocCheck({ allowed, favorites, onCopy, copiedDomain, disabled }: Props) {
  const [open, setOpen] = useState(false);
  const ad = useAdHocCheck();

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="mt-6 inline-flex items-center gap-2 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.25em] text-stone-500 border border-ink/15 hover:text-ink hover:border-ink transition-colors"
      >
        <Plus size={11} /> check a specific domain
      </button>
    );
  }

  const submit = () => ad.check(allowed);
  const close = () => { ad.clear(); ad.setQuery(''); setOpen(false); };

  return (
    <div className="mt-6 pt-4 border-t border-ink/10 animate-fade-up">
      <div className="flex items-center justify-between mb-2">
        <label className="block font-mono text-[10px] uppercase tracking-[0.25em] text-stone-500">
          check a specific domain
        </label>
        <button
          onClick={close}
          aria-label="Close"
          className="text-stone-400 hover:text-ink transition-colors"
        >
          <X size={14} />
        </button>
      </div>
      <div className="flex items-end gap-3">
        <input
          type="text"
          value={ad.query}
          onChange={(e) => ad.setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !disabled && !ad.isChecking) submit(); }}
          placeholder="pdfify.io  —  or just  pdfify  for all your TLDs"
          className="flex-1 bg-transparent border-0 border-b border-ink px-0 py-2 font-serif text-base placeholder:text-stone-400 focus:outline-none"
        />
        <button
          onClick={submit}
          disabled={disabled || ad.isChecking || !ad.query.trim()}
          className="inline-flex items-center gap-2 px-4 py-2 font-mono text-[10px] uppercase tracking-[0.2em] border-2 border-ink text-ink transition-all hover:-translate-y-0.5 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:translate-y-0"
        >
          {ad.isChecking ? <><Loader2 size={11} className="animate-spin" /> checking</> : 'check'}
        </button>
      </div>
      {ad.error && (
        <p className="mt-2 font-serif italic text-sm text-clay-dark">{ad.error}</p>
      )}
      {disabled && !ad.error && (
        <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.25em] text-stone-400">
          waiting for the main search to finish…
        </p>
      )}
      {ad.results.length > 0 && (
        <ul className="mt-4">
          {ad.results.map((r, i) => (
            <ResultRow
              key={r.domain}
              row={r}
              index={i}
              starred={favorites.has(r.domain)}
              onStar={() => favorites.toggle({ domain: r.domain, rationale: '' }, '')}
              onCopy={onCopy}
              copied={copiedDomain === r.domain}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function ResultRow({ row, index, starred, onStar, onCopy, copied }: {
  row: AdHocResult; index: number; starred: boolean;
  onStar: () => void; onCopy: (d: string) => void; copied: boolean;
}) {
  const isAvailable = row.status === 'available';
  const isError = row.status === 'error';
  const isUnknown = row.status === 'unknown';
  const isTaken = row.status === 'taken';

  return (
    <li
      className="animate-fade-up py-2 flex items-center gap-3 md:gap-4 border-b border-ink/10"
      style={{ animationDelay: `${Math.min(index, 8) * 25}ms` }}
    >
      <button
        onClick={() => isAvailable && onCopy(row.domain)}
        disabled={!isAvailable}
        className={`font-mono text-[15px] text-left shrink-0 transition-opacity ${
          isAvailable ? 'font-medium hover:opacity-70' :
          isTaken ? 'text-stone-400 line-through cursor-default' :
          'text-stone-500 cursor-default'
        }`}
        title={isAvailable ? 'Copy domain' : undefined}
      >
        {row.domain}
      </button>
      <StatusChip status={row.status} />
      {row.price !== null && isAvailable && (
        <span
          className="font-mono text-[10px] uppercase tracking-[0.15em] text-stone-400 shrink-0"
          title="approximate first-year registrar price; confirm at checkout"
        >
          ~${row.price}/yr
        </span>
      )}
      <div className="flex items-center gap-3 shrink-0 ml-auto">
        {isAvailable && (
          <>
            {copied && <span className="font-mono text-[9px] uppercase tracking-[0.25em] text-stone-500">copied</span>}
            <button
              onClick={onStar}
              className={`inline-flex items-center transition-colors ${starred ? 'text-rust' : 'text-mute'}`}
              aria-label={starred ? 'Remove from favorites' : 'Save to favorites'}
              aria-pressed={starred}
              title={starred ? 'Saved' : 'Save'}
            >
              <Star size={12} fill={starred ? 'currentColor' : 'none'} />
            </button>
            <button
              onClick={() => onCopy(row.domain)}
              className="inline-flex items-center font-mono text-stone-400 hover:text-stone-900 transition-colors"
              aria-label="Copy"
            >
              <Copy size={11} />
            </button>
            <RegisterLink domain={row.domain} />
          </>
        )}
        {isError && (
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-clay-dark">
            couldn't reach DNS
          </span>
        )}
        {isUnknown && (
          <span className="font-serif italic text-sm text-stone-500">
            unknown — try again
          </span>
        )}
      </div>
    </li>
  );
}

function StatusChip({ status }: { status: AdHocResult['status'] }) {
  if (status === 'available') {
    return (
      <span className="font-mono text-[9px] uppercase tracking-[0.25em] text-moss shrink-0">
        available
      </span>
    );
  }
  if (status === 'taken') {
    return (
      <span className="font-mono text-[9px] uppercase tracking-[0.25em] text-stone-400 shrink-0">
        taken
      </span>
    );
  }
  return null;
}
