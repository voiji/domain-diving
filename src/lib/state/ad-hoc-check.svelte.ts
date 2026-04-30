// Owns the ad-hoc check query, results, and in-flight abort.
// Targets are derived from the parsed input:
//   exact → [domain]
//   sld   → [`${sld}.${tld}` for tld in allowed]
// Runs Promise.allSettled so a single AbortError or network blip doesn't
// blank the rest of the batch.

import { checkAvailability, type DnsStatus } from '../dns';
import { parseDomainInput } from '../parse-domain';
import { priceFor } from '../tlds';

export interface AdHocResult {
  domain: string;
  status: DnsStatus;
  price: number | null;
}

function reasonToMessage(reason: 'empty' | 'empty-tld' | 'empty-sld' | 'bad-chars'): string {
  switch (reason) {
    case 'empty':
      return 'Type a domain or word to check.';
    case 'empty-tld':
      return 'Looks like a trailing dot. Try `pdfify.io` or just `pdfify`.';
    case 'empty-sld':
      return 'Missing the name part. Try `pdfify.io`.';
    case 'bad-chars':
      return 'Letters, digits, and dashes only — no leading/trailing dash.';
  }
}

export class AdHocCheckStore {
  query = $state('');
  results = $state<AdHocResult[]>([]);
  isChecking = $state(false);
  error = $state<string | null>(null);

  private abort: AbortController | null = null;

  clear = (): void => {
    this.abort?.abort();
    this.abort = null;
    this.results = [];
    this.error = null;
    this.isChecking = false;
  };

  dispose = (): void => {
    this.abort?.abort();
  };

  check = (allowed: Set<string>): void => {
    const parsed = parseDomainInput(this.query);

    if (parsed.kind === 'invalid') {
      this.error = reasonToMessage(parsed.reason);
      this.results = [];
      return;
    }

    let targets: string[];
    if (parsed.kind === 'exact') {
      targets = [parsed.domain];
    } else {
      if (allowed.size === 0) {
        this.error = 'Pick at least one TLD above to check across.';
        this.results = [];
        return;
      }
      targets = Array.from(allowed).map((tld) => `${parsed.sld}.${tld}`);
    }

    this.error = null;

    this.abort?.abort();
    const ctrl = new AbortController();
    this.abort = ctrl;

    this.isChecking = true;
    Promise.allSettled(targets.map((d) => checkAvailability(d, ctrl.signal))).then((settled) => {
      if (ctrl.signal.aborted) return;
      this.results = settled.map(
        (s, i): AdHocResult => ({
          domain: targets[i],
          status: s.status === 'fulfilled' ? s.value : 'error',
          price: priceFor(targets[i]),
        }),
      );
      this.isChecking = false;
    });
  };
}
