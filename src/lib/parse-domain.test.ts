import { describe, expect, test } from 'bun:test';
import { parseDomainInput } from './parse-domain';

describe('parseDomainInput — exact (contains a dot)', () => {
  test('plain domain', () => {
    expect(parseDomainInput('pdfify.io')).toEqual({ kind: 'exact', domain: 'pdfify.io' });
  });
  test('lowercases', () => {
    expect(parseDomainInput('Pdfify.IO')).toEqual({ kind: 'exact', domain: 'pdfify.io' });
  });
  test('strips https://, www., and trailing /', () => {
    expect(parseDomainInput('https://www.pdfify.io/')).toEqual({
      kind: 'exact',
      domain: 'pdfify.io',
    });
  });
  test('trims surrounding whitespace', () => {
    expect(parseDomainInput('  pdfify.io  ')).toEqual({ kind: 'exact', domain: 'pdfify.io' });
  });
  test('multi-segment TLDs accepted as exact (foo.co.uk)', () => {
    expect(parseDomainInput('foo.co.uk')).toEqual({ kind: 'exact', domain: 'foo.co.uk' });
  });
});

describe('parseDomainInput — sld (no dot)', () => {
  test('bare word', () => {
    expect(parseDomainInput('pdfify')).toEqual({ kind: 'sld', sld: 'pdfify' });
  });
  test('lowercases bare', () => {
    expect(parseDomainInput('PDFify')).toEqual({ kind: 'sld', sld: 'pdfify' });
  });
  test('digits ok', () => {
    expect(parseDomainInput('pdf2')).toEqual({ kind: 'sld', sld: 'pdf2' });
  });
});

describe('parseDomainInput — invalid', () => {
  test('empty', () => {
    expect(parseDomainInput('')).toEqual({ kind: 'invalid', reason: 'empty' });
  });
  test('whitespace only', () => {
    expect(parseDomainInput('   ')).toEqual({ kind: 'invalid', reason: 'empty' });
  });
  test('exact with empty TLD label', () => {
    expect(parseDomainInput('pdfify.')).toEqual({ kind: 'invalid', reason: 'empty-tld' });
  });
  test('exact with empty SLD label', () => {
    expect(parseDomainInput('.io')).toEqual({ kind: 'invalid', reason: 'empty-sld' });
  });
  test('leading dash in SLD', () => {
    expect(parseDomainInput('-pdfify.io')).toEqual({ kind: 'invalid', reason: 'bad-chars' });
  });
  test('trailing dash in SLD', () => {
    expect(parseDomainInput('pdfify-.io')).toEqual({ kind: 'invalid', reason: 'bad-chars' });
  });
  test('invalid char in SLD', () => {
    expect(parseDomainInput('pdfify!.io')).toEqual({ kind: 'invalid', reason: 'bad-chars' });
  });
  test('invalid char in bare SLD', () => {
    expect(parseDomainInput('pdf ify')).toEqual({ kind: 'invalid', reason: 'bad-chars' });
  });
  test('invalid char in TLD', () => {
    expect(parseDomainInput('pdfify.i!o')).toEqual({ kind: 'invalid', reason: 'bad-chars' });
  });
});
