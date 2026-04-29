// Parse user input from the ad-hoc check field. Three shapes:
//   exact   — input contains a `.`. After normalization, used directly for a DNS check.
//   sld     — no dot. Caller fans out across the user's allowed TLDs.
//   invalid — empty / bad chars / empty label.

export type ParsedInput =
  | { kind: 'exact'; domain: string }
  | { kind: 'sld'; sld: string }
  | { kind: 'invalid'; reason: 'empty' | 'empty-tld' | 'empty-sld' | 'bad-chars' };

const LABEL_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

export function parseDomainInput(raw: string): ParsedInput {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { kind: 'invalid', reason: 'empty' };

  const stripped = trimmed
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '');

  if (!stripped.includes('.')) {
    return LABEL_RE.test(stripped)
      ? { kind: 'sld', sld: stripped }
      : { kind: 'invalid', reason: 'bad-chars' };
  }

  const parts = stripped.split('.');
  const sld = parts[0];
  const tldLabels = parts.slice(1);

  if (sld === '') return { kind: 'invalid', reason: 'empty-sld' };
  if (tldLabels.some((p) => p === '')) return { kind: 'invalid', reason: 'empty-tld' };
  if (!LABEL_RE.test(sld)) return { kind: 'invalid', reason: 'bad-chars' };
  if (tldLabels.some((p) => !LABEL_RE.test(p))) return { kind: 'invalid', reason: 'bad-chars' };

  return { kind: 'exact', domain: stripped };
}
