import { Clock, Trash2 } from 'lucide-react';
import { type HistorySession, timeAgo } from '../lib/storage';
import type { HistoryApi } from '../hooks/use-history';

interface Props {
  history: HistoryApi;
  onLoad: (s: HistorySession) => void;
}

export function HistoryPanel({ history, onLoad }: Props) {
  return (
    <details className="mt-8">
      <summary className="cursor-pointer font-mono text-[10px] uppercase tracking-[0.3em] text-stone-500 hover:text-stone-900 transition-colors flex items-center gap-2">
        <Clock size={11} />
        Recent searches · {history.list.length}
      </summary>
      <ul className="mt-3">
        {history.list.map((s) => (
          <HistoryRow key={s.id} session={s} onLoad={() => onLoad(s)} onDelete={() => history.remove(s.id)} />
        ))}
        <li className="pt-3">
          <button
            onClick={history.clear}
            className="font-mono text-[10px] uppercase tracking-[0.25em] text-stone-400 hover:text-stone-900 transition-colors"
          >
            clear all history
          </button>
        </li>
      </ul>
    </details>
  );
}

function HistoryRow({ session, onLoad, onDelete }: { session: HistorySession; onLoad: () => void; onDelete: () => void }) {
  const availCount = session.attempts.filter((a) => a.status === 'available').length;
  return (
    <li className="py-2 flex items-center gap-3 border-b border-ink/[0.08]">
      <button
        onClick={onLoad}
        className="flex-1 min-w-0 text-left hover:opacity-70 transition-opacity"
        title="Reopen this search"
      >
        <div className="font-serif italic text-[14px] truncate">"{session.idea}"</div>
        <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-stone-400 mt-0.5">
          {timeAgo(session.endedAt)} · {availCount} available · {session.attempts.length} tried
        </div>
      </button>
      <button
        onClick={onDelete}
        className="inline-flex items-center text-stone-400 hover:text-stone-900 transition-colors shrink-0"
        aria-label="Delete from history"
        title="Delete"
      >
        <Trash2 size={12} />
      </button>
    </li>
  );
}
