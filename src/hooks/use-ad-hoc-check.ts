// Owns the ad-hoc check query, results, and in-flight abort.
// Targets are derived from the parsed input:
//   exact → [domain]
//   sld   → [`${sld}.${tld}` for tld in allowed]
// Runs Promise.allSettled so a single AbortError or network blip doesn't
// blank the rest of the batch.

import { useEffect, useRef, useState } from 'react';
import { checkAvailability, type DnsStatus } from '../lib/dns';
import { parseDomainInput } from '../lib/parse-domain';
import { priceFor } from '../lib/tlds';

export interface AdHocResult {
  domain: string;
  status: DnsStatus;
  price: number | null;
}

export interface UseAdHocCheck {
  query: string;
  setQuery: (s: string) => void;
  results: AdHocResult[];
  isChecking: boolean;
  error: string | null;
  check: (allowed: Set<string>) => void;
  clear: () => void;
}

function reasonToMessage(reason: 'empty' | 'empty-tld' | 'empty-sld' | 'bad-chars'): string {
  switch (reason) {
    case 'empty': return 'Type a domain or word to check.';
    case 'empty-tld': return 'Looks like a trailing dot. Try `pdfify.io` or just `pdfify`.';
    case 'empty-sld': return 'Missing the name part. Try `pdfify.io`.';
    case 'bad-chars': return 'Letters, digits, and dashes only — no leading/trailing dash.';
  }
}

export function useAdHocCheck(): UseAdHocCheck {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AdHocResult[]>([]);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const clear = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setResults([]);
    setError(null);
    setIsChecking(false);
  };

  const check = (allowed: Set<string>) => {
    const parsed = parseDomainInput(query);

    if (parsed.kind === 'invalid') {
      setError(reasonToMessage(parsed.reason));
      setResults([]);
      return;
    }

    let targets: string[];
    if (parsed.kind === 'exact') {
      targets = [parsed.domain];
    } else {
      if (allowed.size === 0) {
        setError('Pick at least one TLD above to check across.');
        setResults([]);
        return;
      }
      targets = Array.from(allowed).map((tld) => `${parsed.sld}.${tld}`);
    }

    setError(null);

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setIsChecking(true);
    Promise.allSettled(targets.map((d) => checkAvailability(d, ctrl.signal)))
      .then((settled) => {
        if (ctrl.signal.aborted) return;
        const next: AdHocResult[] = settled.map((s, i) => ({
          domain: targets[i],
          status: s.status === 'fulfilled' ? s.value : 'error',
          price: priceFor(targets[i]),
        }));
        setResults(next);
        setIsChecking(false);
      });
  };

  return { query, setQuery, results, isChecking, error, check, clear };
}
