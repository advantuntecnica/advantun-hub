import http from 'http';
import https from 'https';

const MAX_FAVICON_BYTES = 200 * 1024;
const MAX_HTML_BYTES = 180 * 1024;
const REQUEST_TIMEOUT_MS = 5000;

function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === 'localhost' ||
    h.endsWith('.local') ||
    h.endsWith('.lan') ||
    /^10\./.test(h) ||
    /^127\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h)
  );
}

interface RawFetchResult {
  status: number;
  contentType: string;
  body: Buffer;
  finalUrl: string;
}

function fetchBuffer(
  rawUrl: string,
  opts: { insecure?: boolean; maxBytes: number; redirectsLeft?: number },
): Promise<RawFetchResult | null> {
  return new Promise((resolve) => {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      resolve(null);
      return;
    }

    const isHttps = parsed.protocol === 'https:';
    const mod = isHttps ? https : http;
    const allowInsecure = Boolean(opts.insecure) || isPrivateHost(parsed.hostname);

    const req = mod.request(
      parsed,
      {
        method: 'GET',
        timeout: REQUEST_TIMEOUT_MS,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
          Accept: '*/*',
        },
        ...(isHttps ? { rejectUnauthorized: !allowInsecure } : {}),
      },
      (res) => {
        const status = res.statusCode || 0;
        const loc = res.headers.location;
        if (status >= 300 && status < 400 && loc && (opts.redirectsLeft ?? 3) > 0) {
          res.resume();
          try {
            const nextUrl = new URL(loc, parsed).toString();
            void fetchBuffer(nextUrl, {
              ...opts,
              redirectsLeft: (opts.redirectsLeft ?? 3) - 1,
            }).then(resolve);
          } catch {
            resolve(null);
          }
          return;
        }

        if (status < 200 || status >= 300) {
          res.resume();
          resolve(null);
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total <= opts.maxBytes) {
            chunks.push(chunk);
          } else {
            res.destroy();
          }
        });
        res.on('end', () => {
          if (total === 0 || total > opts.maxBytes) {
            resolve(null);
            return;
          }
          resolve({
            status,
            contentType: String(res.headers['content-type'] || ''),
            body: Buffer.concat(chunks),
            finalUrl: parsed.toString(),
          });
        });
        res.on('error', () => resolve(null));
      },
    );

    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
    req.end();
  });
}

function inferImageMime(contentType: string, urlStr: string, buf: Buffer): string | null {
  const ct = contentType.split(';')[0].trim().toLowerCase();
  if (ct.startsWith('image/')) return ct;

  // Sniff magic bytes
  if (buf.length >= 4) {
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) return 'image/x-icon';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif';
    const head = buf.slice(0, 128).toString('utf-8').trim().toLowerCase();
    if (head.includes('<svg')) return 'image/svg+xml';
  }

  const lowerUrl = urlStr.toLowerCase();
  if (lowerUrl.endsWith('.ico')) return 'image/x-icon';
  if (lowerUrl.endsWith('.png')) return 'image/png';
  if (lowerUrl.endsWith('.svg')) return 'image/svg+xml';
  if (lowerUrl.endsWith('.webp')) return 'image/webp';
  return null;
}

function extractIconLinksFromHtml(html: string, baseUrl: string): string[] {
  const links: string[] = [];
  const regex = /<link\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const tag = match[0];
    const relMatch = /\brel\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (!relMatch) continue;
    const rel = relMatch[1].toLowerCase();
    if (!rel.includes('icon')) continue;
    const hrefMatch = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (!hrefMatch || !hrefMatch[1].trim()) continue;
    try {
      const resolved = new URL(hrefMatch[1].trim(), baseUrl).toString();
      if (!links.includes(resolved)) links.push(resolved);
    } catch {
      // ignore invalid href
    }
  }
  return links;
}

export async function fetchImageAsDataUrl(
  imageUrl: string,
  insecure = false,
): Promise<string | null> {
  if (!imageUrl) return null;
  if (imageUrl.startsWith('data:image/')) return imageUrl;

  const res = await fetchBuffer(imageUrl, { insecure, maxBytes: MAX_FAVICON_BYTES });
  if (!res || res.body.length < 40) return null;

  const mime = inferImageMime(res.contentType, res.finalUrl, res.body);
  if (!mime) return null;

  return `data:${mime};base64,${res.body.toString('base64')}`;
}

export async function extractFaviconDataUrl(
  siteUrl: string,
  insecure = false,
): Promise<string | null> {
  let parsed: URL;
  try {
    const normalized = /^https?:\/\//i.test(siteUrl.trim()) ? siteUrl.trim() : `https://${siteUrl.trim()}`;
    parsed = new URL(normalized);
  } catch {
    return null;
  }

  const origin = parsed.origin;
  const candidates: string[] = [];

  // 1. Parse HTML <link rel="icon"> tags
  const htmlRes = await fetchBuffer(parsed.toString(), { insecure, maxBytes: MAX_HTML_BYTES });
  if (htmlRes && htmlRes.contentType.toLowerCase().includes('html')) {
    const html = htmlRes.body.toString('utf-8');
    const found = extractIconLinksFromHtml(html, htmlRes.finalUrl);
    for (const u of found) candidates.push(u);
  }

  // 2. Well-known fallback paths (including Proxmox & NetBox)
  const fallbacks = [
    `${origin}/favicon.ico`,
    `${origin}/favicon.png`,
    `${origin}/favicon.svg`,
    `${origin}/pve2/images/logo-128.png`,
    `${origin}/pve2/images/favicon.ico`,
    `${origin}/static/netbox.ico`,
    `${origin}/static/favicon.ico`,
  ];
  for (const fb of fallbacks) {
    if (!candidates.includes(fb)) candidates.push(fb);
  }

  for (const url of candidates) {
    const dataUrl = await fetchImageAsDataUrl(url, insecure);
    if (dataUrl) return dataUrl;
  }

  return null;
}
