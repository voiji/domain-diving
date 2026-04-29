import { useState } from 'react';
import { Loader2, Star, Copy, ExternalLink } from 'lucide-react';
import {
  type AttemptRow, type AttemptStatus,
  extractKeywords, relevanceScore,
} from '../lib/names';
import { tldOf, priceFor } from '../lib/tlds';
import type { FavoritesApi } from '../hooks/use-favorites';

type SortMode = 'default' | 'relevance' | 'shortest' | 'tld';

interface Props {
  attempts: AttemptRow[];
  idea: string;
  favorites: FavoritesApi;
  onCopy: (domain: string) => void;
  copiedDomain: string | null;
}

export function CandidatesList({ attempts, idea, favorites, onCopy, copiedDomain }: Props) {
  const [sortMode, setSortMode] = useState<SortMode>('default');
  const available = attempts.filter((a) => a.status === 'available');
  const others = attempts.filter((a) => a.status !== 'available');
  const sorted = sortAvailable(available, sortMode, idea);

  return (
    <section>
      <Header available={available.length} tried={attempts.length} sortMode={sortMode} setSortMode={setSortMode} />
      {available.length > 0 && (
        <ul>
          {sorted.map((row, i) => (
            <AvailableRow
              key={row.domain}
              row={row}
              index={i}
              starred={favorites.has(row.domain)}
              onStar={() => favorites.toggle(row, idea)}
              onCopy={onCopy}
              copied={copiedDomain === row.domain}
            />
          ))}
        </ul>
      )}
      {others.length > 0 && <TriedList rows={others} hasAvailableAbove={available.length > 0} />}
    </section>
  );
}

function sortAvailable(available: AttemptRow[], mode: SortMode, idea: string): AttemptRow[] {
  if (mode === 'shortest') return [...available].sort((a, b) => a.domain.length - b.domain.length);
  if (mode === 'tld') return [...available].sort((a, b) =>
    tldOf(a.domain).localeCompare(tldOf(b.domain)) || a.domain.localeCompare(b.domain));
  if (mode === 'relevance') {
    const kws = extractKeywords(idea);
    return [...available].sort((a, b) =>
      relevanceScore(b.domain, kws) - relevanceScore(a.domain, kws) ||
      a.domain.length - b.domain.length);
  }
  return available;
}

function Header({ available, tried, sortMode, setSortMode }: {
  available: number; tried: number; sortMode: SortMode; setSortMode: (m: SortMode) => void;
}) {
  return (
    <div className="flex items-center justify-between mb-3 pb-2 gap-4 flex-wrap border-b border-ink/20">
      <h2 className="font-serif font-[350] text-2xl italic">
        Candidates
        <span className="ml-3 font-mono text-[10px] not-italic uppercase tracking-[0.25em] text-moss">
          {available} available
        </span>
        <span className="ml-2 font-mono text-[10px] not-italic uppercase tracking-[0.25em] text-stone-400">
          · {tried} tried
        </span>
      </h2>
      {available > 1 && (
        <label className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.25em] text-stone-500">
          sort
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="bg-transparent border-b border-stone-400 font-mono text-[10px] uppercase tracking-[0.2em] focus:outline-none cursor-pointer pr-1"
          >
            <option value="default">found</option>
            <option value="relevance">relevance</option>
            <option value="shortest">shortest</option>
            <option value="tld">tld</option>
          </select>
        </label>
      )}
    </div>
  );
}

function AvailableRow({ row, index, starred, onStar, onCopy, copied }: {
  row: AttemptRow; index: number; starred: boolean;
  onStar: () => void; onCopy: (d: string) => void; copied: boolean;
}) {
  const price = priceFor(row.domain);
  return (
    <li
      className="animate-fade-up py-2.5 flex flex-col md:flex-row md:items-center gap-1.5 md:gap-4 border-b border-ink/10"
      style={{ animationDelay: `${Math.min(index, 8) * 25}ms` }}
    >
      <button
        onClick={() => onCopy(row.domain)}
        className="font-mono text-base md:text-[15px] font-medium text-left hover:opacity-70 transition-opacity shrink-0"
        title="Copy domain"
      >
        {row.domain}
      </button>
      {price !== null && (
        <span
          className="font-mono text-[10px] uppercase tracking-[0.15em] text-stone-400 shrink-0"
          title="approximate first-year registrar price; confirm at checkout"
        >
          ~${price}/yr
        </span>
      )}
      {row.rationale && (
        <p className="font-serif italic text-stone-500 text-sm leading-snug truncate flex-1 min-w-0">
          {row.rationale}
        </p>
      )}
      <div className="flex items-center gap-3 shrink-0">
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
      </div>
    </li>
  );
}

function TriedList({ rows, hasAvailableAbove }: { rows: AttemptRow[]; hasAvailableAbove: boolean }) {
  return (
    <div className={hasAvailableAbove ? 'mt-6 pt-4 border-t border-ink/[0.12]' : ''}>
      <h3 className="font-mono text-[10px] uppercase tracking-[0.3em] text-stone-500 mb-2">
        tried · {rows.length}
      </h3>
      <ul className="flex flex-wrap gap-x-3 gap-y-1">
        {rows.map((r) => (
          <li
            key={r.domain}
            className={`animate-fade-up inline-flex items-center gap-1 font-mono text-[10px] ${r.status === 'checking' ? 'text-ink' : 'text-mute'}`}
            title={r.rationale ? `${r.status} — ${r.rationale}` : r.status}
          >
            <StatusDot status={r.status} />
            <span className={r.status === 'taken' ? 'line-through' : ''}>{r.domain}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function StatusDot({ status }: { status: AttemptStatus }) {
  if (status === 'checking') return <Loader2 size={10} className="animate-spin opacity-50" />;
  const color =
    status === 'available' ? 'bg-moss' :
    status === 'taken' ? 'bg-rust' :
    'bg-mute';
  return <span className={`inline-block w-1.5 h-1.5 rounded-full ${color}`} aria-label={status} />;
}

export function RegisterLink({ domain }: { domain: string }) {
  return (
    <a
      href={`https://www.namecheap.com/domains/registration/results/?domain=${encodeURIComponent(domain)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.2em] text-rust hover:opacity-70 transition-opacity"
    >
      <span className="ink-underline">register</span>
      <ExternalLink size={10} />
    </a>
  );
}
