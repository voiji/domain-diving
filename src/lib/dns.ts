// DNS-based availability inference via Google's public-DNS resolver.
// NXDOMAIN (Status 3) → available. Authoritative records → taken.
// This is heuristic; some registered-but-unconfigured names may read as 'unknown'.

export type DnsStatus = 'available' | 'taken' | 'unknown' | 'error';

const RESOLVER = 'https://dns.google/resolve';

interface DnsResponse {
  Status: number;
  Answer?: unknown[];
  Authority?: unknown[];
}

async function resolve(
  name: string,
  type: 'NS' | 'SOA',
  signal?: AbortSignal,
): Promise<DnsResponse> {
  const res = await fetch(`${RESOLVER}?name=${encodeURIComponent(name)}&type=${type}`, { signal });
  return res.json();
}

export async function checkTldValid(tld: string, signal?: AbortSignal): Promise<boolean> {
  try {
    const data = await resolve(tld, 'NS', signal);
    return data.Status === 0 && Array.isArray(data.Answer) && data.Answer.length > 0;
  } catch {
    return false;
  }
}

export async function checkAvailability(domain: string, signal?: AbortSignal): Promise<DnsStatus> {
  try {
    const ns = await resolve(domain, 'NS', signal);
    if (ns.Status === 3) return 'available';
    if (ns.Status === 0 && Array.isArray(ns.Answer) && ns.Answer.length > 0) return 'taken';

    const soa = await resolve(domain, 'SOA', signal);
    if (soa.Status === 3) return 'available';
    if (
      soa.Status === 0 &&
      ((soa.Answer && soa.Answer.length) || (soa.Authority && soa.Authority.length))
    )
      return 'taken';
    return 'unknown';
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw e;
    return 'error';
  }
}
