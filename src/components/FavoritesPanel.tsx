import { Star, X } from 'lucide-react';
import { priceFor } from '../lib/tlds';
import type { Favorite } from '../lib/storage';
import type { FavoritesApi } from '../hooks/use-favorites';

interface Props {
  favorites: FavoritesApi;
  onCopy: (domain: string) => void;
}

export function FavoritesPanel({ favorites, onCopy }: Props) {
  return (
    <details className="mt-12" open>
      <summary className="cursor-pointer font-mono text-[10px] uppercase tracking-[0.3em] text-stone-500 hover:text-stone-900 transition-colors flex items-center gap-2">
        <Star size={11} className="text-rust fill-current stroke-current" />
        Saved · {favorites.list.length}
      </summary>
      <ul className="mt-3">
        {favorites.list.map((f) => (
          <FavoriteRow key={f.domain} fav={f} onCopy={onCopy} onRemove={() => favorites.toggle(f, f.idea)} />
        ))}
      </ul>
    </details>
  );
}

function FavoriteRow({ fav, onCopy, onRemove }: { fav: Favorite; onCopy: (d: string) => void; onRemove: () => void }) {
  const price = priceFor(fav.domain);
  const ideaSnippet = fav.idea.length > 50 ? fav.idea.slice(0, 50) + '…' : fav.idea;
  return (
    <li className="py-2 flex flex-col md:flex-row md:items-center gap-1.5 md:gap-3 text-[13px] border-b border-ink/[0.08]">
      <button
        onClick={() => onCopy(fav.domain)}
        className="font-mono font-medium text-left hover:opacity-70 transition-opacity shrink-0"
        title="Copy domain"
      >
        {fav.domain}
      </button>
      {price !== null && (
        <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-stone-400 shrink-0">~${price}/yr</span>
      )}
      <span className="font-serif italic text-stone-500 text-xs leading-snug truncate flex-1 min-w-0">
        from "{ideaSnippet}"
      </span>
      <div className="flex items-center gap-3 shrink-0">
        <a
          href={`https://www.namecheap.com/domains/registration/results/?domain=${encodeURIComponent(fav.domain)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono text-[10px] uppercase tracking-[0.2em] text-rust hover:opacity-70 transition-opacity"
        >
          register →
        </a>
        <button
          onClick={onRemove}
          className="inline-flex items-center text-stone-400 hover:text-stone-900 transition-colors"
          aria-label="Remove from favorites"
          title="Remove"
        >
          <X size={12} />
        </button>
      </div>
    </li>
  );
}
