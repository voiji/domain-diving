import { describe, expect, test } from 'bun:test';
import { parseNamesJson } from './names';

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
