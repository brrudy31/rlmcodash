const ALLOWED_SUFFIXES = ['zillow.com', 'prospects.com'];

export function allowedListingUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || /^\d+$/.test(host.replace(/\./g, ''))) return null;
  const ok = ALLOWED_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  if (!ok) return null;
  return url;
}

export function listingKind(url: URL): 'zillow' | 'prospects' {
  return url.hostname.toLowerCase().endsWith('prospects.com') ? 'prospects' : 'zillow';
}

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
};

/** Fetch a listing page without following a redirect onto a different host. */
export async function fetchListingHtml(start: URL): Promise<{ ok: true; html: string } | { ok: false; status: number }> {
  let current = start;
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(current.toString(), { redirect: 'manual', headers: FETCH_HEADERS });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return { ok: false, status: res.status };
      const next = allowedListingUrl(new URL(loc, current).toString());
      if (!next) return { ok: false, status: 400 };
      current = next;
      continue;
    }
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, html: await res.text() };
  }
  return { ok: false, status: 400 };
}
