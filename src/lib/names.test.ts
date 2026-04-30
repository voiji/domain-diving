import { describe, expect, test } from 'bun:test';
import { filterRelevance, isRelevant, parseNamesJson, rationaleMentionsKeyword } from './names';

const domains = (text: string) => parseNamesJson(text).map((n) => n.domain);

describe('parseNamesJson — strategy 1: balanced JSON blocks', () => {
  test('plain `{names:[…]}` envelope', () => {
    const out = parseNamesJson(`{"names":[
      {"domain":"foundry.com","rationale":"why"},
      {"domain":"plotline.io","rationale":"why2"}
    ]}`);
    expect(out).toEqual([
      { domain: 'foundry.com', rationale: 'why' },
      { domain: 'plotline.io', rationale: 'why2' },
    ]);
  });

  test('strips markdown fences', () => {
    const out = domains('```json\n{"names":[{"domain":"foundry.com","rationale":"x"}]}\n```');
    expect(out).toEqual(['foundry.com']);
  });

  test('flattens stacked blocks (model emitted two JSON objects)', () => {
    const out = domains(`
      {"names":[{"domain":"foundry.com","rationale":"a"}]}
      {"names":[{"domain":"plotline.io","rationale":"b"}]}
    `);
    expect(out).toEqual(['foundry.com', 'plotline.io']);
  });

  test('flattens bare arrays', () => {
    const out = domains('[{"domain":"foundry.com","rationale":"a"}]');
    expect(out).toEqual(['foundry.com']);
  });

  test('string-aware scanner ignores braces inside string values', () => {
    // The rationale contains `}` — a naive depth counter would unbalance and bail.
    const out = domains('{"names":[{"domain":"foundry.com","rationale":"weird } char"}]}');
    expect(out).toEqual(['foundry.com']);
  });

  test('preserves rationale text', () => {
    const out = parseNamesJson(
      '{"names":[{"domain":"foundry.com","rationale":"hands-on workshop vibe"}]}',
    );
    expect(out[0].rationale).toBe('hands-on workshop vibe');
  });
});

describe('parseNamesJson — strategy 2: regex fallback for malformed JSON', () => {
  test('extracts pairs when JSON.parse would fail (duplicate keys, no closing bracket)', () => {
    // Malformed: missing closing braces. extractJsonBlocks finds nothing parseable.
    const malformed = `"domain":"foundry.com","rationale":"first"
                       "domain":"plotline.io","rationale":"second"`;
    expect(domains(malformed)).toEqual(['foundry.com', 'plotline.io']);
  });

  test('rationale optional on regex path', () => {
    const out = parseNamesJson(`garbled "domain":"foundry.com" more garbage`);
    expect(out).toEqual([{ domain: 'foundry.com', rationale: '' }]);
  });
});

describe('parseNamesJson — strategy 3: plain-text fallback', () => {
  test('extracts domains from a newline-separated list', () => {
    const out = domains(`Here are some ideas:
      foundry.com
      plotline.io
      kindle.so`);
    expect(out).toEqual(['foundry.com', 'plotline.io', 'kindle.so']);
  });

  test('handles multi-segment TLDs (.co.uk)', () => {
    const out = domains('try foundry.co.uk');
    expect(out).toEqual(['foundry.co.uk']);
  });
});

describe('parseNamesJson — normalization', () => {
  test('lowercases and strips http(s):// + trailing /', () => {
    const out = domains('{"names":[{"domain":"https://Foundry.COM/","rationale":"x"}]}');
    expect(out).toEqual(['foundry.com']);
  });

  test('dedups repeated domains across blocks', () => {
    const out = domains(`
      {"names":[{"domain":"foundry.com","rationale":"a"}]}
      {"names":[{"domain":"foundry.com","rationale":"b"}]}
    `);
    expect(out).toEqual(['foundry.com']);
  });
});

describe('parseNamesJson — filters', () => {
  test('rejects stems shorter than 4 chars', () => {
    expect(domains('{"names":[{"domain":"abc.com","rationale":"x"}]}')).toEqual([]);
  });

  test('rejects stems longer than 14 chars', () => {
    expect(domains('{"names":[{"domain":"abcdefghijklmno.com","rationale":"x"}]}')).toEqual([]);
  });

  test('rejects hyphenated domains (regex disallows them)', () => {
    expect(domains('{"names":[{"domain":"foo-bar.com","rationale":"x"}]}')).toEqual([]);
  });

  test('rejects placeholder names the model loves to invent', () => {
    expect(
      domains(
        '{"names":[{"domain":"trailmark.com","rationale":"x"},{"domain":"basenote.io","rationale":"y"}]}',
      ),
    ).toEqual([]);
  });

  test('rejects domains starting with a digit', () => {
    expect(domains('{"names":[{"domain":"123foo.com","rationale":"x"}]}')).toEqual([]);
  });
});

describe('parseNamesJson — edge cases', () => {
  test('empty string → []', () => {
    expect(parseNamesJson('')).toEqual([]);
  });

  test('null/undefined coerced via String() → []', () => {
    expect(parseNamesJson(null as unknown as string)).toEqual([]);
    expect(parseNamesJson(undefined as unknown as string)).toEqual([]);
  });

  test('pure prose with no domains → []', () => {
    expect(parseNamesJson('I cannot help with that request.')).toEqual([]);
  });

  test('garbage envelope shape → []', () => {
    expect(parseNamesJson('{"items":[{"name":"foundry.com"}]}')).toEqual([]);
  });
});

describe('rationaleMentionsKeyword', () => {
  test('returns true when rationale shares a 4-char prefix with any keyword', () => {
    expect(rationaleMentionsKeyword('a pdf editing helper', ['pdf', 'editing', 'toolkit'])).toBe(
      true,
    );
  });
  test('case-insensitive', () => {
    expect(rationaleMentionsKeyword('PDF EDITING ANGLE', ['pdf'])).toBe(true);
  });
  test('returns false when rationale is empty', () => {
    expect(rationaleMentionsKeyword('', ['pdf'])).toBe(false);
  });
  test('returns false with no keywords', () => {
    expect(rationaleMentionsKeyword('a pdf helper', [])).toBe(false);
  });
  test('returns false when none overlap (the coinclip case)', () => {
    expect(
      rationaleMentionsKeyword('a new coin clip for the coin clipping industry', [
        'pdf',
        'editing',
        'toolkit',
        'online',
      ]),
    ).toBe(false);
  });
});

describe('isRelevant', () => {
  test('passes when domain stem contains a keyword stem', () => {
    expect(
      isRelevant({ domain: 'pdfsmith.io', rationale: 'unrelated text here' }, ['pdf', 'editing']),
    ).toBe(true);
  });
  test('passes when only rationale mentions a keyword (brandable case)', () => {
    expect(
      isRelevant({ domain: 'quillpress.io', rationale: 'crafted pdf workflow' }, [
        'pdf',
        'editing',
      ]),
    ).toBe(true);
  });
  test('drops when neither domain nor rationale touches any keyword', () => {
    expect(
      isRelevant(
        { domain: 'coinclip.io', rationale: 'a new coin clip for the coin clipping industry' },
        ['pdf', 'editing', 'toolkit', 'online'],
      ),
    ).toBe(false);
  });
  test('accepts everything when keyword list is empty', () => {
    expect(isRelevant({ domain: 'anything.io', rationale: '' }, [])).toBe(true);
  });
});

describe('filterRelevance', () => {
  test('keeps on-topic, drops off-topic for "pdf editing toolkit online"', () => {
    const candidates = [
      { domain: 'pdfsmith.io', rationale: 'pdf-focused toolkit' },
      { domain: 'editline.app', rationale: 'crisp online editing' },
      { domain: 'coinclip.io', rationale: 'a new coin clip for the coin clipping industry' },
    ];
    const out = filterRelevance(candidates, 'pdf editing toolkit online');
    expect(out.map((n) => n.domain)).toEqual(['pdfsmith.io', 'editline.app']);
  });
  test('returns input unchanged when idea has no extractable keywords', () => {
    const candidates = [{ domain: 'anything.io', rationale: '' }];
    expect(filterRelevance(candidates, 'a the of')).toEqual(candidates);
  });
});
