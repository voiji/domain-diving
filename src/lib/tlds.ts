// TLD universe — preset rosters + rough first-year registrar prices.
// Prices are guidance only; the registrar sets the real number at checkout.

export const COMMON_TLDS = [
  'com',
  'io',
  'ai',
  'co',
  'app',
  'dev',
  'xyz',
  'so',
  'me',
  'studio',
  'net',
  'club',
] as const;
export const EXTRA_TLDS = [
  'org',
  'fyi',
  'tech',
  'pl',
  'eu',
  'design',
  'agency',
  'store',
  'online',
  'site',
  'blog',
  'info',
  'biz',
  'cc',
  'tv',
  'fm',
  'sh',
  'gg',
] as const;

export const TLD_PRICE_USD: Record<string, number> = {
  com: 11,
  net: 13,
  org: 13,
  io: 35,
  ai: 80,
  co: 30,
  app: 15,
  dev: 15,
  xyz: 13,
  me: 20,
  so: 40,
  studio: 30,
  club: 13,
  fyi: 20,
  tech: 48,
  pl: 8,
  eu: 8,
  design: 50,
  agency: 25,
  store: 50,
  online: 35,
  site: 25,
  blog: 30,
  info: 25,
  biz: 17,
  cc: 30,
  tv: 35,
  fm: 90,
  sh: 70,
  gg: 70,
};

export function tldOf(domain: string): string {
  return domain.split('.').slice(1).join('.');
}

export function priceFor(domain: string): number | null {
  return TLD_PRICE_USD[tldOf(domain)] ?? null;
}
