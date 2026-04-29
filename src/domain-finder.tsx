import { useEffect, useState } from 'react';
import { Sparkles, Loader2, RotateCcw, X, AlertTriangle } from 'lucide-react';

import { useTldPicker } from './hooks/use-tld-picker';
import { useEnginePicker } from './hooks/use-engine-picker';
import { useDomainSearch } from './hooks/use-domain-search';
import { useFavorites } from './hooks/use-favorites';
import { useHistory } from './hooks/use-history';
import { TARGET_AVAILABLE } from './lib/names';
import type { HistorySession } from './lib/storage';

import { EngineBadge } from './components/EngineBadge';
import { TldPicker } from './components/TldPicker';
import { CandidatesList } from './components/CandidatesList';
import { FavoritesPanel } from './components/FavoritesPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { AdHocCheck } from './components/AdHocCheck';

const EXAMPLE_PROMPTS = [
  'a meditation app for new parents that times exercises to the baby nap',
  'an indie newsletter about lesser-known European trains',
  'a marketplace for handmade ceramic mugs from small studios',
];

export default function DomainDivining() {
  const [idea, setIdea] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copiedDomain, setCopiedDomain] = useState<string | null>(null);

  const tld = useTldPicker({ onError: setError });
  const engine = useEnginePicker();
  const search = useDomainSearch({ engine, getTlds: () => tld.allowed, onError: setError });
  const favorites = useFavorites();
  const history = useHistory();

  // Save the just-finished run to history.
  useEffect(() => {
    if (search.phase !== 'done' || !search.session || search.attempts.length === 0) return;
    history.save({
      id: search.session.id,
      idea,
      startedAt: search.session.startedAt,
      endedAt: Date.now(),
      attempts: search.attempts,
      tlds: Array.from(tld.allowed),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.phase]);

  const start = () => { setError(null); search.start(idea.trim()); };
  const findMore = () => { setError(null); search.findMore(idea.trim()); };

  const reset = () => {
    search.reset();
    setIdea('');
    setError(null);
  };

  const loadHistorySession = (s: HistorySession) => {
    search.loadSession(s);
    setIdea(s.idea);
    tld.setAllowed(new Set(s.tlds));
    setError(null);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const copy = (domain: string) => {
    navigator.clipboard?.writeText(domain);
    setCopiedDomain(domain);
    setTimeout(() => setCopiedDomain((c) => (c === domain ? null : c)), 1400);
  };

  const statusLine = computeStatusLine(engine, search);
  const canStart = idea.trim().length > 0 && engine.state !== 'detecting' && tld.allowed.size > 0;
  const showReset = (search.available.length > 0 || search.phase === 'done') && !search.isWorking;
  const showFindMore = search.phase === 'done' && search.available.length > 0;
  const hasAnyContent = search.available.length > 0 || favorites.list.length > 0 || history.list.length > 0;

  useEffect(() => {
    async function init() {
      await engine.ensureSelection().then((selection) => {
        console.log('Engine selection :', selection);
      });
    }
    init();
  }, [engine]);

  useEffect(() => {
    console.log({profile: engine.deviceProfile})
  }, [engine]);

  return (
    <>
      <div className="paper text-ink min-h-screen w-full">
        <div className="max-w-3xl mx-auto px-6 py-12 md:py-20">

          <Header engine={engine} />

          <div className="mb-10">
            <IdeaInput
              value={idea}
              onChange={setIdea}
              disabled={search.isWorking}
              onSubmit={start}
              showExamples={!idea && search.attempts.length === 0 && search.phase === 'idle'}
            />

            <AdHocCheck
              allowed={tld.allowed}
              favorites={favorites}
              onCopy={copy}
              copiedDomain={copiedDomain}
              disabled={search.isWorking}
            />

            <TldPicker tld={tld} disabled={search.isWorking} />

            <ActionRow
              isWorking={search.isWorking}
              canStart={canStart}
              onStart={start}
              onCancel={search.cancel}
              showReset={showReset}
              onReset={reset}
            />

            {error && <ErrorBanner message={error} />}
          </div>

          {statusLine && <StatusLine text={statusLine} live={search.isWorking} />}

          {search.attempts.length > 0 && (
            <CandidatesList
              attempts={search.attempts}
              idea={idea}
              favorites={favorites}
              onCopy={copy}
              copiedDomain={copiedDomain}
            />
          )}

          {showFindMore && <FindMoreButton onClick={findMore} disabled={search.isWorking} />}

          {favorites.list.length > 0 && <FavoritesPanel favorites={favorites} onCopy={copy} />}
          {history.list.length > 0 && <HistoryPanel history={history} onLoad={loadHistorySession} />}

          {hasAnyContent && <Footnote />}
        </div>
      </div>
    </>
  );
}

// =====================================================================================
// Page-level UI bits — small enough to read inline; extracted only for naming.
// =====================================================================================

function Header({ engine }: { engine: ReturnType<typeof useEnginePicker> }) {
  return (
    <header className="mb-12">
      <div className="flex items-center gap-2 mb-5 font-mono text-[10px] uppercase tracking-[0.3em] text-stone-500">
        <Sparkles size={12} />
        <span>domain divining</span>
        <span className="flex-1 h-px ml-3 bg-ink/15"></span>
        <EngineBadge state={engine.state} label={engine.label} icon={engine.icon} profile={engine.deviceProfile} />
      </div>
      <h1 className="font-serif font-[350] text-5xl md:text-7xl leading-[0.95] tracking-tight">
        Names you<br />
        <em className="italic font-light">can actually buy.</em>
      </h1>
      <p className="font-serif text-lg md:text-xl text-stone-600 mt-6 max-w-xl leading-snug">
        Tell us what you're building. We'll pick the best model your machine can run —
        browser-native if available, otherwise local, otherwise cloud — and only show you names that aren't already spoken for.
      </p>
    </header>
  );
}

interface IdeaInputProps {
  value: string;
  onChange: (s: string) => void;
  disabled: boolean;
  onSubmit: () => void;
  showExamples: boolean;
}

function IdeaInput({ value, onChange, disabled, onSubmit, showExamples }: IdeaInputProps) {
  return (
    <>
      <label className="block font-mono text-[10px] uppercase tracking-[0.3em] text-stone-500 mb-3">
        What are you building?
      </label>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="A meditation app for new parents that pairs a 5-minute exercise with the baby's nap timer…"
        rows={3}
        className="w-full bg-transparent border-0 border-b-2 border-ink px-0 py-3 font-serif text-xl md:text-2xl placeholder:text-stone-400 focus:outline-none resize-none transition-colors"
        disabled={disabled}
        onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') onSubmit(); }}
      />
      {showExamples && (
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-stone-400 self-center mr-1">try</span>
          {EXAMPLE_PROMPTS.map((ex) => (
            <button
              key={ex}
              onClick={() => onChange(ex)}
              className="font-serif italic text-sm text-stone-500 hover:text-stone-900 transition-colors text-left"
            >
              "{ex.length > 48 ? ex.slice(0, 48) + '…' : ex}"
            </button>
          ))}
        </div>
      )}
    </>
  );
}

interface ActionRowProps {
  isWorking: boolean;
  canStart: boolean;
  onStart: () => void;
  onCancel: () => void;
  showReset: boolean;
  onReset: () => void;
}

function ActionRow({ isWorking, canStart, onStart, onCancel, showReset, onReset }: ActionRowProps) {
  return (
    <div className="flex items-center justify-between mt-6 gap-4 flex-wrap">
      {isWorking ? (
        <button
          onClick={onCancel}
          className="group inline-flex items-center gap-3 px-6 py-3 font-mono text-sm uppercase tracking-[0.2em] bg-ink text-paper shadow-block transition-all hover:-translate-y-0.5"
        >
          <span className="relative flex items-center justify-center w-4 h-4">
            <Loader2 size={16} className="animate-spin opacity-60 absolute" />
            <X size={11} strokeWidth={3} className="absolute" />
          </span>
          Cancel
        </button>
      ) : (
        <button
          onClick={onStart}
          disabled={!canStart}
          className="group inline-flex items-center gap-3 px-6 py-3 font-mono text-sm uppercase tracking-[0.2em] bg-rust text-white shadow-block transition-all hover:-translate-y-0.5 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:translate-y-0"
        >
          Find available names
          <span className="inline-block transition-transform group-hover:translate-x-1">→</span>
        </button>
      )}
      {showReset && (
        <button
          onClick={onReset}
          className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.25em] text-stone-500 hover:text-stone-900 transition-colors"
        >
          <RotateCcw size={12} /> start over
        </button>
      )}
    </div>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="mt-4 p-3 font-serif italic text-sm flex items-start gap-2 bg-clay text-clay-dark">
      <AlertTriangle size={14} className="shrink-0 mt-0.5" />
      <span>{message}</span>
    </div>
  );
}

function StatusLine({ text, live }: { text: string; live: boolean }) {
  return (
    <div className="mb-6 font-mono text-[11px] uppercase tracking-[0.25em] text-stone-500 flex items-center gap-2">
      {live && <span className="animate-blink-soft inline-block w-1.5 h-1.5 rounded-full bg-moss"></span>}
      {text}
    </div>
  );
}

function FindMoreButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <div className="mt-10 flex justify-center">
      <button
        onClick={onClick}
        disabled={disabled}
        className="group inline-flex items-center gap-2 px-5 py-2.5 font-mono text-[11px] uppercase tracking-[0.25em] border-2 border-ink text-ink transition-all hover:-translate-y-0.5"
      >
        <Sparkles size={13} /> Find more names
      </button>
    </div>
  );
}

function Footnote() {
  return (
    <p className="mt-12 pt-6 font-mono text-[10px] uppercase tracking-[0.25em] text-stone-400 leading-relaxed border-t border-ink/15">
      availability inferred from public dns. prices are approximate first-year
      registrar list rates — confirm at checkout before purchase. saved data lives in
      this browser only.
    </p>
  );
}

// Pure: derive the live one-liner under the input from search + engine state.
function computeStatusLine(
  engine: ReturnType<typeof useEnginePicker>,
  search: ReturnType<typeof useDomainSearch>,
): string | null {
  if (engine.state === 'loading') return 'Setting up — preparing the model…';
  if (search.phase === 'generating') {
    return search.available.length > 0
      ? `Need a few more — generating round ${search.round}…`
      : `Generating candidates${search.round > 1 ? ` — round ${search.round}` : '…'}`;
  }
  if (search.phase === 'checking') {
    const { checked, total } = search.progress;
    return `Checking — ${checked}/${total} this round · ${search.available.length} of ${TARGET_AVAILABLE} found`;
  }
  if (search.phase === 'done' && search.available.length === 0) return 'Came up empty. Try a different angle, or run it again.';
  if (search.phase === 'done' && search.available.length < TARGET_AVAILABLE) return `Stopped at ${search.available.length}. Tap "find more" to keep digging.`;
  return null;
}
