import dns from 'dns';
import net from 'net';
import type {
  AppLanguage,
  DnsblCheckRow,
  IpReputationResult,
  MacVendorLookupResult,
  MacVendorPrefixItem,
  MacVendorRow,
  ProviderCategory,
  ProviderCheckRow,
  ProviderVerdict,
  SpeedtestLookupResult,
  SpeedtestResultData,
  WhoisResult,
} from '../shared/types';
import { tr } from '../shared/i18n';

// ============================================================================
// EXPANDED LOCAL OUI DATABASE (ISP / Wireless / Fiber OLT-ONT / Enterprise)
// ============================================================================
const LOCAL_OUI_DB: Record<string, string> = {
  // MikroTik
  '00:0C:42': 'MikroTik',
  '08:55:31': 'MikroTik',
  '18:FD:74': 'MikroTik',
  '2C:C8:1B': 'MikroTik',
  '48:8F:5A': 'MikroTik',
  '48:A9:8A': 'MikroTik',
  '4C:5E:0C': 'MikroTik',
  '64:D1:54': 'MikroTik',
  '6C:3B:6B': 'MikroTik',
  '74:4D:28': 'MikroTik',
  '78:9A:18': 'MikroTik',
  'B8:69:F4': 'MikroTik',
  'C4:AD:34': 'MikroTik',
  'CC:2D:E0': 'MikroTik',
  'D4:01:C3': 'MikroTik',
  'D4:CA:6D': 'MikroTik',
  'DC:2C:6E': 'MikroTik',
  'E4:8D:8C': 'MikroTik',
  'F4:1E:57': 'MikroTik',
  // Ubiquiti
  '00:15:6D': 'Ubiquiti',
  '00:27:22': 'Ubiquiti',
  '04:18:D6': 'Ubiquiti',
  '18:E8:29': 'Ubiquiti',
  '24:5A:4C': 'Ubiquiti',
  '24:A4:3C': 'Ubiquiti',
  '44:D9:E7': 'Ubiquiti',
  '60:22:32': 'Ubiquiti',
  '68:72:51': 'Ubiquiti',
  '68:D7:9A': 'Ubiquiti',
  '70:A7:41': 'Ubiquiti',
  '74:83:C2': 'Ubiquiti',
  '74:AC:B9': 'Ubiquiti',
  '78:45:58': 'Ubiquiti',
  '78:8A:20': 'Ubiquiti',
  '80:2A:A8': 'Ubiquiti',
  '9C:05:D6': 'Ubiquiti',
  'B4:FB:E4': 'Ubiquiti',
  'D0:21:F9': 'Ubiquiti',
  'DC:9F:DB': 'Ubiquiti',
  'E0:63:DA': 'Ubiquiti',
  'F0:9F:C2': 'Ubiquiti',
  'FC:EC:DA': 'Ubiquiti',
  // Cambium / Mimosa / Siklu / Ceragon / Ligowave
  '00:04:56': 'Cambium Networks',
  '58:C1:7A': 'Cambium Networks',
  'BC:E6:7C': 'Cambium Networks',
  '20:B5:C6': 'Mimosa Networks',
  '00:24:A4': 'Siklu Communication',
  '00:0A:25': 'Ceragon Networks',
  '00:19:3B': 'LigoWave',
  // Huawei / ZTE / FiberHome / Nokia / VSOL / C-Data / BDCOM (OLT / ONT)
  '00:E0:FC': 'Huawei Technologies',
  '04:F9:38': 'Huawei Technologies',
  '28:6E:D4': 'Huawei Technologies',
  '48:46:FB': 'Huawei Technologies',
  '54:25:EA': 'Huawei Technologies',
  '70:72:3C': 'Huawei Technologies',
  '80:B6:86': 'Huawei Technologies',
  'AC:E2:15': 'Huawei Technologies',
  'CC:A2:23': 'Huawei Technologies',
  'E4:68:A3': 'Huawei Technologies',
  '00:19:C6': 'ZTE Corporation',
  '2C:95:7F': 'ZTE Corporation',
  '34:4B:50': 'ZTE Corporation',
  '54:22:F8': 'ZTE Corporation',
  '68:1A:B2': 'ZTE Corporation',
  '74:A7:8E': 'ZTE Corporation',
  'D0:15:4A': 'ZTE Corporation',
  '00:0A:C2': 'FiberHome Telecom',
  '4C:1B:86': 'FiberHome Telecom',
  '70:F9:6D': 'FiberHome Telecom',
  '00:19:15': 'Nokia / Alcatel-Lucent',
  '38:72:C0': 'Nokia / Alcatel-Lucent',
  'E0:67:B3': 'C-Data Technology',
  'C0:B1:01': 'VSOL / Guangzhou V-Solution',
  '00:E0:0F': 'BDCOM / Shanghai Baud Data',
  // TP-Link / Mercusys / Tenda / D-Link / Netgear / Asus / Linksys
  '14:CC:20': 'TP-Link Technologies',
  '1C:3B:F3': 'TP-Link Technologies',
  '50:C7:BF': 'TP-Link Technologies',
  '60:E3:27': 'TP-Link Technologies',
  '74:DA:88': 'TP-Link Technologies',
  '98:DA:C4': 'TP-Link Technologies',
  'A4:2B:B0': 'TP-Link Technologies',
  'B0:4E:26': 'TP-Link Technologies',
  'C0:25:E9': 'TP-Link Technologies',
  'D8:0D:17': 'TP-Link Technologies',
  'E8:DE:27': 'TP-Link Technologies',
  'F4:F2:6D': 'TP-Link Technologies',
  'C4:71:54': 'Mercusys Technologies',
  'C8:3A:35': 'Tenda Technology',
  'CC:2D:21': 'Tenda Technology',
  '00:1B:11': 'D-Link Corporation',
  '1C:7E:E5': 'D-Link Corporation',
  '28:10:7B': 'D-Link Corporation',
  '00:1E:2A': 'NETGEAR',
  '28:C6:8E': 'NETGEAR',
  'A0:40:A0': 'NETGEAR',
  '04:D4:C4': 'ASUSTek Computer',
  '2C:FD:A1': 'ASUSTek Computer',
  '00:18:F8': 'Cisco-Linksys',
  // Cisco / Juniper / Fortinet / Aruba / Ruijie / Extreme / Arista
  '00:00:0C': 'Cisco Systems',
  '00:1B:D5': 'Cisco Systems',
  '00:26:99': 'Cisco Systems',
  '2C:54:2D': 'Cisco Systems',
  '68:BD:AB': 'Cisco Systems',
  '00:05:85': 'Juniper Networks',
  '2C:6B:F5': 'Juniper Networks',
  '40:B4:F0': 'Juniper Networks',
  '00:09:0F': 'Fortinet',
  '70:4C:A5': 'Fortinet',
  '90:6C:AC': 'Fortinet',
  '00:0B:86': 'Aruba / HPE',
  '24:DE:C6': 'Aruba / HPE',
  '58:69:6C': 'Ruijie Networks',
  '00:1C:73': 'Arista Networks',
  // VoIP / Cameras / IoT
  '00:0B:82': 'Grandstream Networks',
  'C0:74:AD': 'Grandstream Networks',
  '00:15:65': 'Yealink Network',
  '80:5E:C0': 'Yealink Network',
  '28:57:BE': 'Hikvision Digital',
  '44:19:B6': 'Hikvision Digital',
  'C0:56:E3': 'Hikvision Digital',
  '3C:EF:8C': 'Dahua Technology',
  'A0:BD:1D': 'Dahua Technology',
  // Virtualization / Servers / NICs / Client Devices
  '00:50:56': 'VMware',
  '00:0C:29': 'VMware',
  '08:00:27': 'Oracle VirtualBox',
  '52:54:00': 'QEMU / KVM',
  'BC:24:11': 'Proxmox Server Solutions',
  '00:15:5D': 'Microsoft Hyper-V',
  'B8:27:EB': 'Raspberry Pi Foundation',
  'DC:A6:32': 'Raspberry Pi Trading',
  'E4:5F:01': 'Raspberry Pi Trading',
  '2C:CF:67': 'Raspberry Pi Ltd',
  '00:1B:21': 'Intel Corporate',
  '3C:FD:FE': 'Intel Corporate',
  'A0:36:9F': 'Intel Corporate',
  '00:E0:4C': 'Realtek Semiconductor',
  '52:54:05': 'Realtek Semiconductor',
  '18:66:DA': 'Dell Inc.',
  'D4:BE:D9': 'Dell Inc.',
  '3C:D9:2B': 'Hewlett Packard Enterprise',
  '9C:8E:99': 'Hewlett Packard Enterprise',
  '00:25:90': 'Super Micro Computer',
  'AC:1F:6B': 'Super Micro Computer',
  '00:1C:B3': 'Apple Inc.',
  '3C:22:FB': 'Apple Inc.',
  'A4:83:E7': 'Apple Inc.',
  '00:1A:8A': 'Samsung Electronics',
  '5C:3C:27': 'Samsung Electronics',
  '64:CC:2E': 'Xiaomi Communications',
  'F4:60:E2': 'Xiaomi Communications',
};

const macApiCache = new Map<string, { vendor: string; country?: string; address?: string; blockType?: string }>();

// ============================================================================
// HTTP + TCP HELPERS
// ============================================================================
async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'AdvantunHub/2.0 (Network Tools)',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 5000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'AdvantunHub/2.0 (Network Tools)' },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function queryWhoisServer(server: string, query: string, timeoutMs = 6500, lang: AppLanguage = 'es'): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    let settled = false;
    const sock = net.createConnection({ host: server, port: 43 });

    const done = (err?: Error) => {
      if (settled) return;
      settled = true;
      try {
        sock.destroy();
      } catch {
        // ignore
      }
      if (err) reject(err);
      else resolve(data);
    };

    sock.setTimeout(timeoutMs);
    sock.on('connect', () => {
      // ARIN prefers "n + <ip>" for full non-truncated records
      const payload = server.toLowerCase().includes('whois.arin.net') && !query.includes(' ') ? `n + ${query}` : query;
      sock.write(`${payload}\r\n`);
    });
    sock.on('data', (chunk) => {
      data += chunk.toString('utf-8');
      if (data.length > 200_000) done();
    });
    sock.on('end', () => done());
    sock.on('timeout', () => done(new Error(tr(lang, `Timeout consultando ${server}`, `Timeout querying ${server}`))));
    sock.on('error', (err) => done(err));
  });
}

function extractWhoisReferral(raw: string): string | null {
  const patterns = [
    /^\s*refer:\s*([a-z0-9.-]+)\s*$/im,
    /^\s*whois:\s*([a-z0-9.-]+)\s*$/im,
    /^\s*Registrar WHOIS Server:\s*([a-z0-9.-]+)\s*$/im,
    /^\s*ReferralServer:\s*(?:r?whois:\/\/)?([a-z0-9.-]+)/im,
  ];
  for (const re of patterns) {
    const m = re.exec(raw);
    if (m && m[1] && m[1].includes('.')) {
      return m[1].trim().toLowerCase();
    }
  }
  return null;
}

function extractWhoisField(raw: string, keys: string[]): string | undefined {
  for (const key of keys) {
    const re = new RegExp(`^\\s*${key}\\s*:\\s*(.+)$`, 'im');
    const m = re.exec(raw);
    if (m && m[1]?.trim()) {
      return m[1].trim();
    }
  }
  return undefined;
}

function extractAbuseEmail(raw: string): string | undefined {
  const explicit = extractWhoisField(raw, ['OrgAbuseEmail', 'abuse-mailbox', 'e-mail', 'Email']);
  if (explicit && explicit.includes('@')) return explicit;
  const abuseRe = /([a-z0-9._%+-]*abuse[a-z0-9._%+-]*@[a-z0-9.-]+\.[a-z]{2,})/i;
  const m = abuseRe.exec(raw);
  return m ? m[1] : undefined;
}

function detectRirFromServer(server?: string, raw?: string, lang: AppLanguage = 'es'): string | undefined {
  const hay = `${server || ''} ${raw || ''}`.toLowerCase();
  if (hay.includes('lacnic')) return tr(lang, 'LACNIC (LATAM / Caribe)', 'LACNIC (LATAM / Caribbean)');
  if (hay.includes('arin')) return tr(lang, 'ARIN (Norteamérica)', 'ARIN (North America)');
  if (hay.includes('ripe')) return tr(lang, 'RIPE NCC (Europa / Medio Oriente)', 'RIPE NCC (Europe / Middle East)');
  if (hay.includes('apnic')) return tr(lang, 'APNIC (Asia-Pacífico)', 'APNIC (Asia-Pacific)');
  if (hay.includes('afrinic')) return tr(lang, 'AFRINIC (África)', 'AFRINIC (Africa)');
  return undefined;
}

function isIpv4(s: string): boolean {
  const parts = s.split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function isIpv6(s: string): boolean {
  return s.includes(':') && /^[0-9a-fA-F:.]+$/.test(s);
}

function classifySpecialIpv4(ip: string, lang: AppLanguage = 'es'): string | null {
  const [a, b] = ip.split('.').map(Number);
  if (a === 10) return tr(lang, 'Red Privada RFC 1918 (10.0.0.0/8)', 'Private Network RFC 1918 (10.0.0.0/8)');
  if (a === 172 && b >= 16 && b <= 31) return tr(lang, 'Red Privada RFC 1918 (172.16.0.0/12)', 'Private Network RFC 1918 (172.16.0.0/12)');
  if (a === 192 && b === 168) return tr(lang, 'Red Privada RFC 1918 (192.168.0.0/16)', 'Private Network RFC 1918 (192.168.0.0/16)');
  if (a === 100 && b >= 64 && b <= 127) return 'CGNAT / Carrier-Grade NAT RFC 6598 (100.64.0.0/10)';
  if (a === 127) return tr(lang, 'Loopback local (127.0.0.0/8)', 'Local Loopback (127.0.0.0/8)');
  if (a === 169 && b === 254) return 'Link-Local APIPA (169.254.0.0/16)';
  if (a >= 224) return tr(lang, 'Multicast / Reservada (224.0.0.0+)', 'Multicast / Reserved (224.0.0.0+)');
  if (a === 0) return tr(lang, 'Red actual / No ruteable (0.0.0.0/8)', 'Current / Non-routable network (0.0.0.0/8)');
  return null;
}

// ============================================================================
// TOOL 1: WHOIS IP (+ Domain/ASN) & PUBLIC IP
// ============================================================================
export async function getMyPublicIp(lang: AppLanguage = 'es'): Promise<{ ok: boolean; ip?: string; error?: string }> {
  const j = await fetchJsonWithTimeout<{ ip?: string }>('https://api.ipify.org?format=json', 4500);
  if (j?.ip && isIpv4(j.ip.trim())) {
    return { ok: true, ip: j.ip.trim() };
  }
  const txt = await fetchTextWithTimeout('https://ifconfig.me/ip', 4500);
  if (txt && (isIpv4(txt.trim()) || isIpv6(txt.trim()))) {
    return { ok: true, ip: txt.trim() };
  }
  return { ok: false, error: tr(lang, 'No se pudo obtener tu IP pública.', 'Could not detect your public IP.') };
}

interface IpApiResponse {
  status: string;
  message?: string;
  country?: string;
  countryCode?: string;
  regionName?: string;
  city?: string;
  isp?: string;
  org?: string;
  as?: string;
  asname?: string;
  reverse?: string;
  mobile?: boolean;
  proxy?: boolean;
  hosting?: boolean;
  query?: string;
}

interface RdapResponse {
  name?: string;
  handle?: string;
  startAddress?: string;
  endAddress?: string;
  country?: string;
  cidr0_cidrs?: Array<{ v4prefix?: string; v6prefix?: string; length?: number }>;
  events?: Array<{ eventAction?: string; eventDate?: string }>;
  entities?: Array<{
    roles?: string[];
    vcardArray?: [string, Array<[string, Record<string, unknown>, string, unknown]>];
  }>;
}

function extractRdapEmailAndOrg(rdap: RdapResponse | null): { org?: string; abuseEmail?: string } {
  if (!rdap?.entities) return {};
  let org: string | undefined;
  let abuseEmail: string | undefined;
  for (const ent of rdap.entities) {
    const roles = ent.roles || [];
    const vcard = ent.vcardArray?.[1];
    if (!Array.isArray(vcard)) continue;
    for (const item of vcard) {
      if (item[0] === 'fn' && typeof item[3] === 'string') {
        if (!org || roles.includes('registrant') || roles.includes('administrative')) {
          org = item[3];
        }
      }
      if (item[0] === 'email' && typeof item[3] === 'string') {
        if (roles.includes('abuse') || item[3].toLowerCase().includes('abuse')) {
          abuseEmail = item[3];
        } else if (!abuseEmail) {
          abuseEmail = item[3];
        }
      }
    }
  }
  return { org, abuseEmail };
}

export async function runWhoisLookup(rawTarget: string, lang: AppLanguage = 'es'): Promise<WhoisResult> {
  const startedAt = Date.now();
  const clean = (rawTarget || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .trim();

  if (!clean) {
    return {
      ok: false,
      query: '',
      rawText: '',
      elapsedMs: 0,
      error: tr(lang, 'Ingresa una dirección IP o dominio para consultar WHOIS.', 'Enter an IP address or domain to query WHOIS.'),
    };
  }

  const targetNoPort = clean.includes(':') && !clean.includes('::') ? clean.split(':')[0] : clean;
  let resolvedIp: string | undefined = isIpv4(targetNoPort) || isIpv6(targetNoPort) ? targetNoPort : undefined;

  if (!resolvedIp) {
    try {
      const v4 = await dns.promises.resolve4(targetNoPort);
      if (v4.length > 0) resolvedIp = v4[0];
    } catch {
      try {
        const v6 = await dns.promises.resolve6(targetNoPort);
        if (v6.length > 0) resolvedIp = v6[0];
      } catch {
        // domain might not have A/AAAA; still try WHOIS on domain
      }
    }
  }

  const whoisQueryTarget = isIpv4(targetNoPort) || isIpv6(targetNoPort) ? targetNoPort : targetNoPort;

  // Run Port-43 WHOIS + RDAP + ip-api + Reverse PTR in parallel
  const [whoisPack, ipApi, rdap, ptr] = await Promise.all([
    (async (): Promise<{ server: string; raw: string }> => {
      try {
        const ianaRaw = await queryWhoisServer('whois.iana.org', whoisQueryTarget, 5500, lang);
        const referral = extractWhoisReferral(ianaRaw);
        if (referral && referral !== 'whois.iana.org') {
          try {
            const refRaw = await queryWhoisServer(referral, whoisQueryTarget, 6500, lang);
            // Follow a second referral if present (e.g. registrar WHOIS)
            const secondRef = extractWhoisReferral(refRaw);
            if (secondRef && secondRef !== referral && !isIpv4(whoisQueryTarget)) {
              try {
                const subRaw = await queryWhoisServer(secondRef, whoisQueryTarget, 5500, lang);
                return {
                  server: secondRef,
                  raw: `${subRaw}\n\n# --- ${tr(lang, `Referido desde ${referral}`, `Referred from ${referral}`)} ---\n${refRaw}`,
                };
              } catch {
                return { server: referral, raw: refRaw };
              }
            }
            return { server: referral, raw: refRaw };
          } catch {
            return { server: 'whois.iana.org', raw: ianaRaw };
          }
        }
        return { server: 'whois.iana.org', raw: ianaRaw };
      } catch (err) {
        return {
          server: '',
          raw: err instanceof Error ? `# Port 43 WHOIS unavailable: ${err.message}` : '',
        };
      }
    })(),
    resolvedIp
      ? fetchJsonWithTimeout<IpApiResponse>(
          `http://ip-api.com/json/${encodeURIComponent(resolvedIp)}?fields=status,message,country,countryCode,regionName,city,isp,org,as,asname,reverse,mobile,proxy,hosting,query`,
          5000,
        )
      : Promise.resolve(null),
    resolvedIp
      ? fetchJsonWithTimeout<RdapResponse>(`https://rdap.org/ip/${encodeURIComponent(resolvedIp)}`, 5500)
      : Promise.resolve(null),
    resolvedIp
      ? dns.promises
          .reverse(resolvedIp)
          .then((list) => list[0] || '')
          .catch(() => '')
      : Promise.resolve(''),
  ]);

  const rawText = (whoisPack.raw || '').trim();
  const rdapMeta = extractRdapEmailAndOrg(rdap);
  const rdapCidrObj = rdap?.cidr0_cidrs?.[0];
  const rdapCidr =
    rdapCidrObj && (rdapCidrObj.v4prefix || rdapCidrObj.v6prefix) && rdapCidrObj.length !== undefined
      ? `${rdapCidrObj.v4prefix || rdapCidrObj.v6prefix}/${rdapCidrObj.length}`
      : undefined;

  const createdEvent = rdap?.events?.find((e) => e.eventAction === 'registration')?.eventDate;
  const updatedEvent = rdap?.events?.find((e) => e.eventAction === 'last changed')?.eventDate;

  const ipApiOk = ipApi && ipApi.status === 'success';
  const cidr =
    extractWhoisField(rawText, ['inetnum', 'CIDR', 'NetRange', 'route', 'inet6num']) ||
    rdapCidr ||
    (rdap?.startAddress && rdap?.endAddress ? `${rdap.startAddress} - ${rdap.endAddress}` : undefined);

  const netname = extractWhoisField(rawText, ['netname', 'NetName', 'ownerid']) || rdap?.name;
  const org =
    extractWhoisField(rawText, ['owner', 'OrgName', 'org-name', 'descr', 'Organization']) ||
    rdapMeta.org ||
    (ipApiOk ? ipApi.org : undefined);
  const isp = (ipApiOk ? ipApi.isp : undefined) || org;
  const asn =
    (ipApiOk && ipApi.as ? ipApi.as : undefined) || extractWhoisField(rawText, ['aut-num', 'OriginAS', 'origin']);
  const abuseEmail = extractAbuseEmail(rawText) || rdapMeta.abuseEmail;
  const country = (ipApiOk ? ipApi.country : undefined) || extractWhoisField(rawText, ['country', 'Country']) || rdap?.country;
  const countryCode = (ipApiOk ? ipApi.countryCode : undefined) || rdap?.country;
  const created = extractWhoisField(rawText, ['created', 'RegDate', 'Creation Date']) || createdEvent;
  const updated = extractWhoisField(rawText, ['changed', 'Updated', 'Updated Date', 'last-modified']) || updatedEvent;
  const rir = detectRirFromServer(whoisPack.server, rawText, lang);

  const finalRaw =
    rawText && !rawText.startsWith('# Port 43 WHOIS unavailable')
      ? rawText
      : rdap
        ? JSON.stringify(rdap, null, 2)
        : rawText;

  const hasUsefulData = Boolean(finalRaw || ipApiOk || rdap);

  return {
    ok: hasUsefulData,
    query: targetNoPort,
    resolvedIp,
    whoisServer: whoisPack.server || (rdap ? 'rdap.org' : undefined),
    rir,
    asn,
    isp,
    org,
    netname,
    cidr,
    country,
    countryCode,
    region: ipApiOk ? ipApi.regionName : undefined,
    city: ipApiOk ? ipApi.city : undefined,
    reverseDns: ptr || (ipApiOk ? ipApi.reverse : undefined) || undefined,
    abuseEmail,
    created: created ? created.slice(0, 24) : undefined,
    updated: updated ? updated.slice(0, 24) : undefined,
    proxy: ipApiOk ? Boolean(ipApi.proxy) : undefined,
    hosting: ipApiOk ? Boolean(ipApi.hosting) : undefined,
    mobile: ipApiOk ? Boolean(ipApi.mobile) : undefined,
    rawText: finalRaw,
    elapsedMs: Date.now() - startedAt,
    error: hasUsefulData ? undefined : tr(lang, 'No se obtuvo respuesta WHOIS/RDAP para este destino.', 'No WHOIS/RDAP response received for this target.'),
  };
}

// ============================================================================
// TOOL 2: IP REPUTATION / BLACKLIST / BAN CHECKER (34 DNSBLs + SFS + Proxy + International Providers)
// Zonas verificadas contra 2.0.0.127.<zona> el 2026-12-04.
// ============================================================================
interface DnsblZoneDef {
  name: string;
  zone: string;
  category: 'spam' | 'exploit' | 'proxy' | 'tor' | 'policy';
  region: string;
}

const DNSBL_ZONES: DnsblZoneDef[] = [
  { name: 'Spamhaus ZEN', zone: 'zen.spamhaus.org', category: 'spam', region: 'Global' },
  { name: 'Barracuda RBL', zone: 'b.barracudacentral.org', category: 'spam', region: 'US/Global' },
  { name: 'SpamCop', zone: 'bl.spamcop.net', category: 'spam', region: 'Global' },
  { name: 'SPFBL (LATAM/Regional)', zone: 'dnsbl.spfbl.net', category: 'spam', region: 'LATAM' },
  { name: 'CBL (Malware/Botnet)', zone: 'cbl.abuseat.org', category: 'exploit', region: 'Global' },
  { name: 'Blocklist.de (Attacks)', zone: 'bl.blocklist.de', category: 'exploit', region: 'EU' },
  { name: 'DroneBL (Botnets/DDoS)', zone: 'dnsbl.dronebl.org', category: 'exploit', region: 'Global' },
  { name: 'PSBL', zone: 'psbl.surriel.com', category: 'spam', region: 'US/Global' },
  { name: 'SORBS Aggregate', zone: 'dnsbl.sorbs.net', category: 'spam', region: 'Global' },
  { name: 'SORBS Spam', zone: 'spam.dnsbl.sorbs.net', category: 'spam', region: 'Global' },
  { name: 'UCEPROTECT L1', zone: 'dnsbl-1.uceprotect.net', category: 'spam', region: 'EU' },
  { name: 'UCEPROTECT L2', zone: 'dnsbl-2.uceprotect.net', category: 'spam', region: 'EU' },
  { name: 'LashBack UBL', zone: 'ubl.unsubscore.com', category: 'spam', region: 'US' },
  { name: 'Mailspike BL', zone: 'bl.mailspike.net', category: 'spam', region: 'Global' },
  { name: 'Mailspike Zero-Hour', zone: 'z.mailspike.net', category: 'spam', region: 'Global' },
  { name: 'SEM Black', zone: 'bl.spameatingmonkey.net', category: 'spam', region: 'US/Global' },
  { name: 'SEM Backscatter', zone: 'backscatter.spameatingmonkey.net', category: 'spam', region: 'US/Global' },
  { name: '0spam', zone: 'bl.0spam.org', category: 'spam', region: 'Global' },
  { name: 'InterServer RBL', zone: 'rbl.interserver.net', category: 'spam', region: 'US' },
  { name: 'S5H All', zone: 'all.s5h.net', category: 'spam', region: 'EU' },
  { name: 'GBUdb Truncate', zone: 'truncate.gbudb.net', category: 'spam', region: 'US/Global' },
  { name: 'JustSpam', zone: 'dnsbl.justspam.org', category: 'spam', region: 'EU' },
  { name: 'EFnet (Proxies/Drones)', zone: 'rbl.efnetrbl.org', category: 'proxy', region: 'Global' },
  { name: 'Tor Exit Nodes', zone: 'tor.dan.me.uk', category: 'tor', region: 'Global' },
  { name: 'Realtime Blacklist', zone: 'rbl.realtimeblacklist.com', category: 'spam', region: 'Global' },
  // Proveedores DNSBL internacionales adicionales (verificados activos 2026-12-04)
  { name: 'SpamRATS All', zone: 'all.spamrats.com', category: 'spam', region: 'Global' },
  { name: 'NordSpam (EU)', zone: 'bl.nordspam.com', category: 'spam', region: 'EU' },
  { name: 'Fabel Spamsources (DK)', zone: 'spamsources.fabel.dk', category: 'spam', region: 'EU' },
  { name: 'Suomispam (FI)', zone: 'bl.suomispam.net', category: 'spam', region: 'EU' },
  { name: 'Backscatterer (DE)', zone: 'ips.backscatterer.org', category: 'spam', region: 'EU' },
  { name: 'Korea Services (KR)', zone: 'korea.services.net', category: 'spam', region: 'APAC' },
  { name: 'Kempt.net (US)', zone: 'dnsbl.kempt.net', category: 'spam', region: 'US' },
  { name: 'ZapBL', zone: 'dnsbl.zapbl.net', category: 'spam', region: 'Global' },
  { name: 'Team Cymru Bogons', zone: 'bogons.cymru.com', category: 'exploit', region: 'Global' },
];

function decodeSpamhausCodes(codes: string[], lang: AppLanguage = 'es'): { status: DnsblCheckRow['status']; reason: string } {
  // Spamhaus returns 127.255.255.252/254/255 when queried via an open public resolver (NOT actually listed!)
  if (codes.some((c) => c.startsWith('127.255.255.'))) {
    return {
      status: 'blocked-resolver',
      reason: tr(
        lang,
        'Consulta bloqueada por resolver DNS público (verificar directo en check.spamhaus.org)',
        'Query blocked by public DNS resolver (verify directly at check.spamhaus.org)',
      ),
    };
  }
  const labels: string[] = [];
  let onlyPbl = true;
  for (const c of codes) {
    if (c === '127.0.0.2') {
      labels.push(tr(lang, 'SBL (Spam confirmado)', 'SBL (Confirmed spam)'));
      onlyPbl = false;
    } else if (c === '127.0.0.3') {
      labels.push('CSS (Snowshoe Spam)');
      onlyPbl = false;
    } else if (c === '127.0.0.4' || c === '127.0.0.9') {
      labels.push('XBL/DROP (Botnet/Exploit)');
      onlyPbl = false;
    } else if (c === '127.0.0.10' || c === '127.0.0.11') {
      labels.push(tr(lang, 'PBL (Rango dinámico/residencial ISP)', 'PBL (ISP dynamic/residential range)'));
    } else {
      labels.push(tr(lang, `Código ${c}`, `Code ${c}`));
      onlyPbl = false;
    }
  }
  return {
    status: onlyPbl ? 'policy-listed' : 'listed',
    reason: labels.join(', '),
  };
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('TIMEOUT')), ms);
    promise
      .then((val) => {
        clearTimeout(t);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(t);
        reject(err);
      });
  });
}

async function checkSingleDnsbl(reversedIp: string, def: DnsblZoneDef, lang: AppLanguage = 'es'): Promise<DnsblCheckRow> {
  const startedAt = Date.now();
  const host = `${reversedIp}.${def.zone}`;
  try {
    const addrs = await withTimeout(dns.promises.resolve4(host), 3500);
    const ms = Date.now() - startedAt;

    // Ignore non-127.x responses (e.g. ISP DNS hijacking / parked NXDOMAIN)
    const validCodes = addrs.filter((a) => a.startsWith('127.'));
    if (validCodes.length === 0) {
      return { name: def.name, zone: def.zone, category: def.category, region: def.region, status: 'clean', ms };
    }

    // Detect open-resolver error responses across RBLs (e.g. 127.255.255.x)
    if (def.zone === 'zen.spamhaus.org') {
      const decoded = decodeSpamhausCodes(validCodes, lang);
      return {
        name: def.name,
        zone: def.zone,
        category: def.category,
        region: def.region,
        status: decoded.status,
        returnCode: validCodes.join(', '),
        reason: decoded.reason,
        ms,
      };
    }

    if (validCodes.some((c) => c.startsWith('127.255.255.'))) {
      return {
        name: def.name,
        zone: def.zone,
        category: def.category,
        region: def.region,
        status: 'blocked-resolver',
        returnCode: validCodes.join(', '),
        reason: tr(lang, 'Resolver DNS bloqueado por el proveedor de la lista', 'DNS resolver blocked by list provider'),
        ms,
      };
    }

    // Fetch TXT reason when actually listed
    let txtReason = '';
    try {
      const txt = await withTimeout(dns.promises.resolveTxt(host), 2000);
      txtReason = txt.map((parts) => parts.join('')).join(' · ').slice(0, 180);
    } catch {
      // TXT optional
    }

    // Detect policy/dynamic-only listings on SORBS (127.0.0.10 = DUHL dynamic IP)
    const isDynamicPolicyOnly =
      def.zone === 'dnsbl.sorbs.net' && validCodes.length === 1 && validCodes[0] === '127.0.0.10';

    return {
      name: def.name,
      zone: def.zone,
      category: def.category,
      region: def.region,
      status: isDynamicPolicyOnly ? 'policy-listed' : 'listed',
      returnCode: validCodes.join(', '),
      reason:
        txtReason ||
        (isDynamicPolicyOnly
          ? tr(lang, 'DUHL (IP dinámica/residencial)', 'DUHL (Dynamic/residential IP)')
          : tr(lang, `Listada (${validCodes.join(', ')})`, `Listed (${validCodes.join(', ')})`)),
      ms,
    };
  } catch (err) {
    const ms = Date.now() - startedAt;
    const code = (err as NodeJS.ErrnoException)?.code || '';
    if (code === 'ENOTFOUND' || code === 'ENODATA') {
      return { name: def.name, zone: def.zone, category: def.category, region: def.region, status: 'clean', ms };
    }
    return {
      name: def.name,
      zone: def.zone,
      category: def.category,
      region: def.region,
      status: 'error',
      reason: code || (err instanceof Error ? err.message : 'Timeout'),
      ms,
    };
  }
}

interface StopForumSpamResponse {
  success: number;
  ip?: {
    appears: number;
    frequency: number;
    confidence?: number;
    lastseen?: string;
  };
}

interface ProviderEvalContext {
  dnsblByZone: Map<string, DnsblCheckRow>;
  listedCount: number;
  policyListedCount: number;
  exploitListedCount: number;
  proxyListedCount: number;
  ipApiOk: boolean;
  proxy: boolean;
  hosting: boolean;
  mobile: boolean;
  tor: boolean;
  sfsAppears: boolean;
  sfsConfidence: number;
  hasPtr: boolean;
  fcrdnsOk: boolean;
  countryCode?: string;
}

interface ProviderDef {
  id: string;
  name: string;
  category: ProviderCategory;
  region: string;
  method: ProviderCheckRow['method'];
  checkUrl?: string;
  /** Zonas DNSBL que el proveedor suele consultar (para correo). */
  mailZones?: string[];
  /** Sensibilidad a datacenter/hosting (streaming y bancos). */
  strictHosting?: boolean;
  strictProxy?: boolean;
}

const INTERNATIONAL_PROVIDERS: ProviderDef[] = [
  // MAIL / MAILTO
  {
    id: 'ms-outlook',
    name: 'Microsoft Outlook / Hotmail / Live',
    category: 'mail',
    region: 'Global',
    method: 'combined',
    mailZones: ['zen.spamhaus.org', 'bl.spamcop.net', 'b.barracudacentral.org', 'dnsbl-1.uceprotect.net', 'bl.mailspike.net'],
    checkUrl: 'https://sendersupport.olc.protection.outlook.com/snds/',
  },
  {
    id: 'ms-365',
    name: 'Microsoft 365 / Exchange Online',
    category: 'mail',
    region: 'Global',
    method: 'combined',
    mailZones: ['zen.spamhaus.org', 'bl.spamcop.net', 'b.barracudacentral.org', 'cbl.abuseat.org', 'all.spamrats.com'],
    checkUrl: 'https://sender.office.com/',
  },
  {
    id: 'gmail',
    name: 'Gmail / Google Workspace',
    category: 'mail',
    region: 'Global',
    method: 'combined',
    mailZones: ['zen.spamhaus.org', 'b.barracudacentral.org', 'bl.spamcop.net', 'cbl.abuseat.org'],
    checkUrl: 'https://postmaster.google.com/',
  },
  {
    id: 'yahoo-aol',
    name: 'Yahoo Mail / AOL',
    category: 'mail',
    region: 'Global',
    method: 'combined',
    mailZones: ['zen.spamhaus.org', 'bl.spamcop.net', 'dnsbl.sorbs.net', 'b.barracudacentral.org'],
    checkUrl: 'https://senders.yahooinc.com/',
  },
  {
    id: 'apple-icloud',
    name: 'Apple iCloud Mail',
    category: 'mail',
    region: 'Global',
    method: 'combined',
    mailZones: ['zen.spamhaus.org', 'b.barracudacentral.org', 'cbl.abuseat.org', 'bl.spamcop.net'],
    checkUrl: 'https://support.apple.com/en-us/102347',
  },
  {
    id: 'proton-mail',
    name: 'Proton Mail',
    category: 'mail',
    region: 'EU/CH',
    method: 'combined',
    mailZones: ['zen.spamhaus.org', 'bl.blocklist.de', 'bl.nordspam.com', 'bl.spamcop.net'],
    checkUrl: 'https://proton.me/support/anti-spam',
  },
  {
    id: 'zoho-mail',
    name: 'Zoho Mail',
    category: 'mail',
    region: 'Global',
    method: 'combined',
    mailZones: ['zen.spamhaus.org', 'bl.spamcop.net', 'b.barracudacentral.org', 'dnsbl.spfbl.net'],
    checkUrl: 'https://www.zoho.com/mail/help/adminconsole/email-deliverability.html',
  },

  // STREAMING
  {
    id: 'netflix',
    name: 'Netflix',
    category: 'streaming',
    region: 'Global',
    method: 'heuristic',
    strictHosting: true,
    strictProxy: true,
    checkUrl: 'https://help.netflix.com/en/node/65',
  },
  {
    id: 'disney-plus',
    name: 'Disney+',
    category: 'streaming',
    region: 'Global',
    method: 'heuristic',
    strictHosting: true,
    strictProxy: true,
  },
  {
    id: 'max-hbo',
    name: 'Max (HBO)',
    category: 'streaming',
    region: 'Global',
    method: 'heuristic',
    strictHosting: true,
    strictProxy: true,
  },
  {
    id: 'prime-video',
    name: 'Amazon Prime Video',
    category: 'streaming',
    region: 'Global',
    method: 'heuristic',
    strictHosting: true,
    strictProxy: true,
  },
  {
    id: 'spotify',
    name: 'Spotify',
    category: 'streaming',
    region: 'Global',
    method: 'heuristic',
    strictHosting: false,
    strictProxy: true,
  },
  {
    id: 'youtube',
    name: 'YouTube / YouTube Premium',
    category: 'streaming',
    region: 'Global',
    method: 'heuristic',
    strictHosting: false,
    strictProxy: false,
  },
  {
    id: 'paramount-plus',
    name: 'Paramount+',
    category: 'streaming',
    region: 'Global',
    method: 'heuristic',
    strictHosting: true,
    strictProxy: true,
  },
  {
    id: 'apple-tv',
    name: 'Apple TV+',
    category: 'streaming',
    region: 'Global',
    method: 'heuristic',
    strictHosting: true,
    strictProxy: true,
  },

  // BANKING & INTERNATIONAL PAYMENTS
  { id: 'hsbc', name: 'HSBC', category: 'banking', region: 'Global/UK', method: 'heuristic', strictHosting: true, strictProxy: true },
  { id: 'santander', name: 'Santander Internacional', category: 'banking', region: 'EU/LATAM', method: 'heuristic', strictHosting: true, strictProxy: true },
  { id: 'bbva', name: 'BBVA Internacional', category: 'banking', region: 'EU/LATAM', method: 'heuristic', strictHosting: true, strictProxy: true },
  { id: 'citibank', name: 'Citibank / Citi', category: 'banking', region: 'US/Global', method: 'heuristic', strictHosting: true, strictProxy: true },
  { id: 'jpmorgan', name: 'JPMorgan Chase', category: 'banking', region: 'US/Global', method: 'heuristic', strictHosting: true, strictProxy: true },
  { id: 'bofa', name: 'Bank of America', category: 'banking', region: 'US', method: 'heuristic', strictHosting: true, strictProxy: true },
  { id: 'barclays', name: 'Barclays', category: 'banking', region: 'UK/EU', method: 'heuristic', strictHosting: true, strictProxy: true },
  { id: 'deutsche-bank', name: 'Deutsche Bank', category: 'banking', region: 'DE/EU', method: 'heuristic', strictHosting: true, strictProxy: true },
  { id: 'paypal', name: 'PayPal', category: 'banking', region: 'Global', method: 'heuristic', strictHosting: true, strictProxy: true },
  { id: 'stripe', name: 'Stripe (Pagos)', category: 'banking', region: 'Global', method: 'heuristic', strictHosting: false, strictProxy: true },
  { id: 'wise', name: 'Wise', category: 'banking', region: 'Global/UK', method: 'heuristic', strictHosting: true, strictProxy: true },
  { id: 'payoneer', name: 'Payoneer', category: 'banking', region: 'Global/US', method: 'heuristic', strictHosting: true, strictProxy: true },
];

const HIGH_RISK_BANKING_COUNTRIES = new Set(['KP', 'IR', 'SY', 'CU', 'RU', 'BY']);

function scoreToVerdict(score: number, hasData: boolean): ProviderVerdict {
  if (!hasData) return 'unknown';
  if (score >= 55) return 'likely-blocked';
  if (score >= 25) return 'review';
  return 'ok';
}

function evaluateInternationalProviders(ctx: ProviderEvalContext, lang: AppLanguage): ProviderCheckRow[] {
  return INTERNATIONAL_PROVIDERS.map((def) => {
    let score = 0;
    const reasons: string[] = [];

    if (def.category === 'mail') {
      const hitZones: string[] = [];
      let pblHit = false;
      for (const z of def.mailZones || []) {
        const row = ctx.dnsblByZone.get(z);
        if (!row) continue;
        if (row.status === 'listed') {
          hitZones.push(row.name);
        } else if (row.status === 'policy-listed') {
          pblHit = true;
        }
      }
      if (hitZones.length > 0) {
        score += Math.min(75, hitZones.length * 40);
        reasons.push(
          tr(
            lang,
            `Listada en ${hitZones.join(', ')}`,
            `Listed on ${hitZones.join(', ')}`,
          ),
        );
      }
      if (pblHit) {
        score += 32;
        reasons.push(
          tr(
            lang,
            'Rango residencial/dinámico (PBL/DUHL) — SMTP directo suele rechazarse',
            'Residential/dynamic range (PBL/DUHL) — direct SMTP is typically rejected',
          ),
        );
      }
      if (!ctx.hasPtr) {
        score += 22;
        reasons.push(
          tr(lang, 'Sin registro PTR (rDNS) configurado', 'Missing PTR (rDNS) record'),
        );
      } else if (!ctx.fcrdnsOk) {
        score += 12;
        reasons.push(
          tr(lang, 'PTR presente pero sin confirmación directa (FCrDNS)', 'PTR present but FCrDNS not confirmed'),
        );
      }
      if (ctx.exploitListedCount > 0 && hitZones.length === 0) {
        score += 35;
        reasons.push(
          tr(lang, 'Reportada en listas de botnet/malware', 'Reported on botnet/malware lists'),
        );
      }
      if (ctx.tor) {
        score += 45;
        reasons.push(tr(lang, 'Nodo de salida Tor detectado', 'Tor exit node detected'));
      }
      if (reasons.length === 0) {
        reasons.push(
          tr(
            lang,
            'Sin bloqueos en listas de correo consultadas y PTR válido',
            'Clean on checked mail DNSBLs with valid PTR',
          ),
        );
      }
      score = Math.min(100, score);
      return {
        id: def.id,
        name: def.name,
        category: def.category,
        region: def.region,
        verdict: scoreToVerdict(score, true),
        riskScore: score,
        reasons,
        method: def.method,
        checkUrl: def.checkUrl,
      };
    }

    if (def.category === 'streaming') {
      if (!ctx.ipApiOk && !ctx.tor && ctx.listedCount === 0) {
        return {
          id: def.id,
          name: def.name,
          category: def.category,
          region: def.region,
          verdict: 'unknown',
          riskScore: 0,
          reasons: [tr(lang, 'Sin datos de clasificación IP (ip-api no respondió)', 'No IP classification data (ip-api unavailable)')],
          method: def.method,
          checkUrl: def.checkUrl,
        };
      }
      if (ctx.tor) {
        score += 75;
        reasons.push(tr(lang, 'Nodo de salida Tor (bloqueo casi seguro)', 'Tor exit node (almost certainly blocked)'));
      }
      if (ctx.proxy) {
        score += def.strictProxy ? 65 : 35;
        reasons.push(tr(lang, 'Detectada como Proxy/VPN', 'Detected as Proxy/VPN'));
      }
      if (ctx.hosting) {
        score += def.strictHosting ? 60 : 25;
        reasons.push(tr(lang, 'IP de Datacenter / Hosting (no residencial)', 'Datacenter / Hosting IP (non-residential)'));
      }
      if (ctx.proxyListedCount > 0 || ctx.exploitListedCount > 0) {
        score += 35;
        reasons.push(tr(lang, 'Listada en DNSBL de proxies o abuso/botnet', 'Listed on proxy or exploit/botnet DNSBL'));
      }
      if (reasons.length === 0) {
        reasons.push(
          tr(
            lang,
            'IP residencial/ISP limpia sin señales de VPN, proxy ni datacenter',
            'Clean residential/ISP IP with no VPN, proxy, or datacenter flags',
          ),
        );
      }
      score = Math.min(100, score);
      return {
        id: def.id,
        name: def.name,
        category: def.category,
        region: def.region,
        verdict: scoreToVerdict(score, true),
        riskScore: score,
        reasons,
        method: def.method,
        checkUrl: def.checkUrl,
      };
    }

    // BANKING / PAYMENTS
    if (!ctx.ipApiOk && !ctx.tor && ctx.listedCount === 0 && !ctx.sfsAppears) {
      return {
        id: def.id,
        name: def.name,
        category: def.category,
        region: def.region,
        verdict: 'unknown',
        riskScore: 0,
        reasons: [tr(lang, 'Sin datos de clasificación IP disponibles', 'No IP classification data available')],
        method: def.method,
        checkUrl: def.checkUrl,
      };
    }
    if (ctx.tor) {
      score += 70;
      reasons.push(tr(lang, 'Nodo Tor — filtros antifraude bancarios bloquean acceso', 'Tor node — banking anti-fraud filters block access'));
    }
    if (ctx.exploitListedCount > 0) {
      score += 45;
      reasons.push(tr(lang, 'Reportada por botnet/malware/ataques', 'Reported for botnet/malware/attacks'));
    }
    if (ctx.proxy) {
      score += def.strictProxy ? 45 : 30;
      reasons.push(tr(lang, 'Proxy/VPN activo (suele disparar captcha o bloqueo)', 'Active Proxy/VPN (often triggers challenge or block)'));
    }
    if (ctx.hosting) {
      score += def.strictHosting ? 35 : 15;
      reasons.push(tr(lang, 'IP de Datacenter / Cloud (riesgo antifraude)', 'Datacenter / Cloud IP (anti-fraud risk)'));
    }
    if (ctx.sfsAppears) {
      score += ctx.sfsConfidence >= 40 ? 35 : 20;
      reasons.push(tr(lang, 'Reportes previos de abuso en StopForumSpam', 'Previous abuse reports on StopForumSpam'));
    }
    if (ctx.listedCount > 0 && ctx.exploitListedCount === 0) {
      score += Math.min(25, ctx.listedCount * 10);
      reasons.push(tr(lang, `Presente en ${ctx.listedCount} lista(s) negra(s) DNSBL`, `Listed on ${ctx.listedCount} DNSBL(s)`));
    }
    if (ctx.countryCode && HIGH_RISK_BANKING_COUNTRIES.has(ctx.countryCode.toUpperCase())) {
      score += 35;
      reasons.push(tr(lang, `Jurisdicción con restricciones bancarias (${ctx.countryCode})`, `Restricted banking jurisdiction (${ctx.countryCode})`));
    }
    if (reasons.length === 0) {
      reasons.push(
        tr(
          lang,
          'Sin señales de riesgo antifraude (IP limpia, sin proxy/Tor/botnet)',
          'No anti-fraud risk signals (clean IP, no proxy/Tor/botnet)',
        ),
      );
    }
    score = Math.min(100, score);
    return {
      id: def.id,
      name: def.name,
      category: def.category,
      region: def.region,
      verdict: scoreToVerdict(score, true),
      riskScore: score,
      reasons,
      method: def.method,
      checkUrl: def.checkUrl,
    };
  });
}

export async function runIpReputationCheck(rawTarget: string, lang: AppLanguage = 'es'): Promise<IpReputationResult> {
  const startedAt = Date.now();
  const clean = (rawTarget || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .split('/')[0]
    .split(':')[0]
    .trim();

  if (!clean) {
    return {
      ok: false,
      query: '',
      ip: '',
      verdict: 'clean',
      riskScore: 0,
      listedCount: 0,
      policyListedCount: 0,
      checkedCount: 0,
      flags: { proxy: false, hosting: false, mobile: false, tor: false, stopForumSpam: false },
      blacklists: [],
      elapsedMs: 0,
      error: tr(lang, 'Ingresa una dirección IP pública o dominio.', 'Enter a public IP address or domain.'),
    };
  }

  let ip = clean;
  if (!isIpv4(ip)) {
    try {
      const resolved = await dns.promises.resolve4(clean);
      if (resolved.length > 0) ip = resolved[0];
      else throw new Error('No IPv4');
    } catch {
      return {
        ok: false,
        query: clean,
        ip: '',
        verdict: 'clean',
        riskScore: 0,
        listedCount: 0,
        policyListedCount: 0,
        checkedCount: 0,
        flags: { proxy: false, hosting: false, mobile: false, tor: false, stopForumSpam: false },
        blacklists: [],
        elapsedMs: Date.now() - startedAt,
        error: tr(
          lang,
          `No se pudo resolver una dirección IPv4 válida para "${clean}".`,
          `Could not resolve a valid IPv4 address for "${clean}".`,
        ),
      };
    }
  }

  const specialReason = classifySpecialIpv4(ip, lang);
  if (specialReason) {
    return {
      ok: true,
      query: clean,
      ip,
      isPrivateOrSpecial: true,
      specialReason,
      verdict: 'clean',
      riskScore: 0,
      listedCount: 0,
      policyListedCount: 0,
      checkedCount: 0,
      flags: { proxy: false, hosting: false, mobile: false, tor: false, stopForumSpam: false },
      blacklists: [],
      elapsedMs: Date.now() - startedAt,
    };
  }

  const reversed = ip.split('.').reverse().join('.');

  const [dnsblRows, sfs, ipApi, ptr] = await Promise.all([
    Promise.all(DNSBL_ZONES.map((z) => checkSingleDnsbl(reversed, z, lang))),
    fetchJsonWithTimeout<StopForumSpamResponse>(
      `https://api.stopforumspam.org/api?ip=${encodeURIComponent(ip)}&json`,
      4500,
    ),
    fetchJsonWithTimeout<IpApiResponse>(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,city,isp,org,as,reverse,mobile,proxy,hosting`,
      4500,
    ),
    dns.promises
      .reverse(ip)
      .then((l) => l[0] || '')
      .catch(() => ''),
  ]);

  // Sort results: listed first, then policy-listed, then clean, then blocked/error
  const rank: Record<DnsblCheckRow['status'], number> = {
    listed: 0,
    'policy-listed': 1,
    clean: 2,
    'blocked-resolver': 3,
    error: 4,
  };
  dnsblRows.sort((a, b) => rank[a.status] - rank[b.status]);

  const listedCount = dnsblRows.filter((r) => r.status === 'listed').length;
  const policyListedCount = dnsblRows.filter((r) => r.status === 'policy-listed').length;
  const checkedCount = dnsblRows.filter((r) => r.status !== 'error' && r.status !== 'blocked-resolver').length;
  const torListed = dnsblRows.some((r) => r.category === 'tor' && r.status === 'listed');
  const exploitListedCount = dnsblRows.filter((r) => r.category === 'exploit' && r.status === 'listed').length;
  const proxyListedCount = dnsblRows.filter((r) => r.category === 'proxy' && r.status === 'listed').length;

  const ipApiOk = Boolean(ipApi && ipApi.status === 'success');
  const sfsAppears = Boolean(sfs?.success && sfs.ip && sfs.ip.appears > 0);
  const sfsConfidence = sfs?.ip?.confidence ?? 0;
  const sfsFrequency = sfs?.ip?.frequency ?? 0;

  const resolvedPtr = ptr || (ipApiOk ? ipApi?.reverse : undefined) || '';
  let fcrdnsOk = false;
  if (resolvedPtr) {
    try {
      const fwd = await withTimeout(dns.promises.resolve4(resolvedPtr), 2000);
      fcrdnsOk = fwd.includes(ip);
    } catch {
      fcrdnsOk = false;
    }
  }

  const dnsblByZone = new Map<string, DnsblCheckRow>();
  for (const row of dnsblRows) dnsblByZone.set(row.zone, row);

  const providers = evaluateInternationalProviders(
    {
      dnsblByZone,
      listedCount,
      policyListedCount,
      exploitListedCount,
      proxyListedCount,
      ipApiOk,
      proxy: Boolean(ipApiOk && ipApi?.proxy),
      hosting: Boolean(ipApiOk && ipApi?.hosting),
      mobile: Boolean(ipApiOk && ipApi?.mobile),
      tor: torListed,
      sfsAppears,
      sfsConfidence,
      hasPtr: Boolean(resolvedPtr),
      fcrdnsOk,
      countryCode: ipApiOk ? ipApi?.countryCode : undefined,
    },
    lang,
  );

  let riskScore = 0;
  riskScore += Math.min(70, listedCount * 24);
  riskScore += Math.min(12, policyListedCount * 8);
  if (sfsAppears) riskScore += Math.min(35, Math.round(15 + sfsConfidence * 0.25));
  if (torListed) riskScore += 20;
  if (ipApiOk && ipApi?.proxy) riskScore += 15;
  riskScore = Math.min(100, riskScore);

  const verdict: IpReputationResult['verdict'] =
    listedCount > 0 || (sfsAppears && sfsConfidence >= 40) || torListed
      ? 'listed'
      : policyListedCount > 0 || (ipApiOk && ipApi?.proxy) || sfsAppears
        ? 'warning'
        : 'clean';

  return {
    ok: true,
    query: clean,
    ip,
    verdict,
    riskScore,
    listedCount,
    policyListedCount,
    checkedCount,
    isp: ipApiOk ? ipApi?.isp : undefined,
    org: ipApiOk ? ipApi?.org : undefined,
    asn: ipApiOk ? ipApi?.as : undefined,
    country: ipApiOk ? ipApi?.country : undefined,
    countryCode: ipApiOk ? ipApi?.countryCode : undefined,
    city: ipApiOk ? ipApi?.city : undefined,
    reverseDns: resolvedPtr || undefined,
    flags: {
      proxy: Boolean(ipApiOk && ipApi?.proxy),
      hosting: Boolean(ipApiOk && ipApi?.hosting),
      mobile: Boolean(ipApiOk && ipApi?.mobile),
      tor: torListed,
      stopForumSpam: sfsAppears,
      sfsFrequency: sfsAppears ? sfsFrequency : undefined,
      sfsConfidence: sfsAppears ? Math.round(sfsConfidence * 10) / 10 : undefined,
      sfsLastSeen: sfsAppears ? sfs?.ip?.lastseen : undefined,
    },
    blacklists: dnsblRows,
    providers,
    elapsedMs: Date.now() - startedAt,
  };
}

// ============================================================================
// TOOL 3: MAC VENDOR SYSTEM (Single + Bulk + IEEE Live API + EUI-64 + Reverse)
// ============================================================================
function extractMacCandidates(rawInput: string): string[] {
  const lines = rawInput
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const found: string[] = [];
  const seen = new Set<string>();

  const macRegex =
    /(?:[0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}|(?:[0-9a-fA-F]{4}\.){2}[0-9a-fA-F]{4}|(?:[0-9a-fA-F]{2}[:-]){2}[0-9a-fA-F]{2}|\b[0-9a-fA-F]{12}\b|\b[0-9a-fA-F]{6}\b/g;

  for (const line of lines) {
    const matches = line.match(macRegex);
    if (matches && matches.length > 0) {
      for (const m of matches) {
        const key = m.toUpperCase();
        if (!seen.has(key)) {
          seen.add(key);
          found.push(m);
        }
      }
    } else if (lines.length === 1) {
      found.push(line);
    }
  }

  return found.slice(0, 60);
}

function computeIpv6LinkLocal(hex12: string): string {
  const bytes = [
    parseInt(hex12.slice(0, 2), 16),
    parseInt(hex12.slice(2, 4), 16),
    parseInt(hex12.slice(4, 6), 16),
    0xff,
    0xfe,
    parseInt(hex12.slice(6, 8), 16),
    parseInt(hex12.slice(8, 10), 16),
    parseInt(hex12.slice(10, 12), 16),
  ];
  // Flip universal/local bit (bit 1 of byte 0)
  bytes[0] = bytes[0] ^ 0x02;
  const hextets: string[] = [];
  for (let i = 0; i < 8; i += 2) {
    const val = ((bytes[i] << 8) | bytes[i + 1]).toString(16);
    hextets.push(val);
  }
  return `fe80::${hextets.join(':')}`;
}

interface MacLookupAppResponse {
  success?: boolean;
  found?: boolean;
  company?: string;
  address?: string;
  country?: string;
  blockType?: string;
  isPrivate?: boolean;
}

async function queryOnlineMacApi(
  oui: string,
  macColon: string,
): Promise<{ vendor: string; country?: string; address?: string; blockType?: string } | null> {
  if (macApiCache.has(oui)) return macApiCache.get(oui)!;

  // Primary: api.maclookup.app (rich IEEE data: company, country, address, blockType)
  const res1 = await fetchJsonWithTimeout<MacLookupAppResponse>(
    `https://api.maclookup.app/v2/macs/${encodeURIComponent(oui.replace(/:/g, ''))}`,
    4500,
  );
  if (res1?.success && res1.found && res1.company) {
    const info = {
      vendor: res1.company.trim(),
      country: res1.country || undefined,
      address: res1.address || undefined,
      blockType: res1.blockType || undefined,
    };
    macApiCache.set(oui, info);
    return info;
  }

  // Fallback: api.macvendors.com
  const res2 = await fetchTextWithTimeout(`https://api.macvendors.com/${encodeURIComponent(macColon)}`, 4000);
  if (res2 && res2.trim() && !res2.trim().startsWith('{')) {
    const info = { vendor: res2.trim() };
    macApiCache.set(oui, info);
    return info;
  }

  return null;
}

export async function runMacVendorLookup(rawInput: string, lang: AppLanguage = 'es'): Promise<MacVendorLookupResult> {
  const startedAt = Date.now();
  const candidates = extractMacCandidates(rawInput || '');

  if (candidates.length === 0) {
    return {
      ok: false,
      rows: [],
      elapsedMs: 0,
      error: tr(
        lang,
        'Ingresa una o más direcciones MAC (ej: D4:CA:6D:12:34:56, D4CA.6D12.3456 o prefijo D4:CA:6D).',
        'Enter one or more MAC addresses (e.g. D4:CA:6D:12:34:56, D4CA.6D12.3456 or prefix D4:CA:6D).',
      ),
    };
  }

  const rows: MacVendorRow[] = [];

  for (const item of candidates) {
    const hex = item.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
    if (hex.length !== 12 && hex.length !== 6) {
      rows.push({
        input: item,
        valid: false,
        macColon: '',
        macDash: '',
        macCisco: '',
        macBare: '',
        oui: '',
        vendor: '',
        isMulticast: false,
        isLocalAdmin: false,
        source: 'unknown',
        error: tr(
          lang,
          'Formato MAC inválido (requiere 6 o 12 dígitos hexadecimales)',
          'Invalid MAC format (requires 6 or 12 hexadecimal digits)',
        ),
      });
      continue;
    }

    const padded = hex.length === 6 ? `${hex}000000` : hex;
    const pairs = padded.match(/.{2}/g)!;
    const oui = `${pairs[0]}:${pairs[1]}:${pairs[2]}`;
    const macColon = hex.length === 12 ? pairs.join(':') : `${oui}:xx:xx:xx`;
    const macDash = hex.length === 12 ? pairs.join('-') : `${pairs[0]}-${pairs[1]}-${pairs[2]}`;
    const macCisco =
      hex.length === 12
        ? `${padded.slice(0, 4)}.${padded.slice(4, 8)}.${padded.slice(8, 12)}`.toLowerCase()
        : `${hex.slice(0, 4)}.${hex.slice(4, 6)}xx.xxxx`.toLowerCase();
    const macBare = hex;

    const firstByte = parseInt(pairs[0], 16);
    const isMulticast = (firstByte & 0x01) !== 0;
    const isLocalAdmin = (firstByte & 0x02) !== 0;
    const ipv6LinkLocal = hex.length === 12 ? computeIpv6LinkLocal(padded) : undefined;

    // 1. Check local instant DB first
    const localVendor = LOCAL_OUI_DB[oui];
    if (localVendor) {
      // Also enrich asynchronously only if single query and not cached, otherwise local is instant!
      let extra: { country?: string; address?: string; blockType?: string } = {};
      if (candidates.length <= 3) {
        const apiExtra = await queryOnlineMacApi(oui, macColon);
        if (apiExtra) {
          extra = {
            country: apiExtra.country,
            address: apiExtra.address,
            blockType: apiExtra.blockType,
          };
        }
      }
      rows.push({
        input: item,
        valid: true,
        macColon,
        macDash,
        macCisco,
        macBare,
        oui,
        vendor: localVendor,
        ...extra,
        isMulticast,
        isLocalAdmin,
        ipv6LinkLocal,
        source: 'local',
      });
      continue;
    }

    // 2. If locally administered (bit 1 set), flag clearly as LAA / Random MAC!
    if (isLocalAdmin) {
      rows.push({
        input: item,
        valid: true,
        macColon,
        macDash,
        macCisco,
        macBare,
        oui,
        vendor: tr(
          lang,
          'MAC Administrada Localmente (LAA / Privada / Randomizada)',
          'Locally Administered MAC (LAA / Private / Randomized)',
        ),
        isMulticast,
        isLocalAdmin,
        ipv6LinkLocal,
        source: 'laa',
      });
      continue;
    }

    // 3. Query global IEEE API
    const apiInfo = await queryOnlineMacApi(oui, macColon);
    if (apiInfo) {
      rows.push({
        input: item,
        valid: true,
        macColon,
        macDash,
        macCisco,
        macBare,
        oui,
        vendor: apiInfo.vendor,
        country: apiInfo.country,
        address: apiInfo.address,
        blockType: apiInfo.blockType,
        isMulticast,
        isLocalAdmin,
        ipv6LinkLocal,
        source: 'ieee-api',
      });
    } else {
      rows.push({
        input: item,
        valid: true,
        macColon,
        macDash,
        macCisco,
        macBare,
        oui,
        vendor: tr(lang, 'Fabricante no encontrado en registro IEEE', 'Vendor not found in IEEE registry'),
        isMulticast,
        isLocalAdmin,
        ipv6LinkLocal,
        source: 'unknown',
      });
    }
  }

  return {
    ok: true,
    rows,
    elapsedMs: Date.now() - startedAt,
  };
}

export function searchMacVendorsByName(query: string): MacVendorPrefixItem[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return [];
  const results: MacVendorPrefixItem[] = [];
  for (const [oui, vendor] of Object.entries(LOCAL_OUI_DB)) {
    if (vendor.toLowerCase().includes(q) || oui.toLowerCase().includes(q)) {
      results.push({ oui, vendor });
    }
  }
  return results.sort((a, b) => a.vendor.localeCompare(b.vendor) || a.oui.localeCompare(b.oui));
}


// ============================================================================
// TOOL 4: SPEEDTEST.NET RESULT ANALYZER (https://www.speedtest.net/api/result/<ID>)
// ============================================================================
function extractSpeedtestId(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (/^\d{5,20}$/.test(s)) return s;
  const match = s.match(/(?:result\/(?:[a-z]+\/)?|api\/result\/)(\d{5,20})/i) || s.match(/(\d{7,20})/);
  return match ? match[1] : '';
}

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function parseSpeedMbpsFromText(text: string, regexes: RegExp[]): number | null {
  for (const rx of regexes) {
    const m = text.match(rx);
    if (m && m[1]) {
      const val = Number(m[1].replace(',', '.'));
      if (Number.isFinite(val)) {
        const unit = (m[2] || 'mbps').toLowerCase();
        if (unit.startsWith('g')) return Math.round(val * 1000 * 100) / 100;
        if (unit.startsWith('k')) return Math.round((val / 1000) * 100) / 100;
        return Math.round(val * 100) / 100;
      }
    }
  }
  return null;
}

async function runNperfOrGenericSpeedLookup(
  rawUrl: string,
  provider: 'nperf' | 'fast' | 'generic',
  lang: AppLanguage,
  startedAt: number,
): Promise<SpeedtestLookupResult> {
  const cleanUrl = /^https?:\/\//i.test(rawUrl)
    ? rawUrl
    : provider === 'nperf'
      ? `https://www.nperf.com/r/${rawUrl.replace(/^nperf:/i, '').trim()}`
      : `https://${rawUrl}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch(cleanUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      },
    });
    if (!res.ok) {
      return {
        ok: false,
        elapsedMs: Date.now() - startedAt,
        error: tr(
          lang,
          `El proveedor respondió con error HTTP ${res.status}.`,
          `Provider returned HTTP error ${res.status}.`,
        ),
      };
    }

    const html = await res.text();
    const ogTitle = (html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ||
      '').trim();
    const ogDesc = (html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      '').trim();
    const corpus = `${ogTitle}\n${ogDesc}\n${html.slice(0, 60000)}`;

    const dlMbps =
      parseSpeedMbpsFromText(corpus, [
        /(?:download|descarga|bajada|dl)[^0-9]{0,25}(\d+(?:[.,]\d+)?)\s*(gb\/s|gbps|mb\/s|mbps|kb\/s|kbps)/i,
        /"download(?:_speed|Speed|Mbps)?"\s*:\s*"?(\d+(?:\.\d+)?)"?/i,
      ]) ?? 0;

    const ulMbps =
      parseSpeedMbpsFromText(corpus, [
        /(?:upload|subida|carga|ul)[^0-9]{0,25}(\d+(?:[.,]\d+)?)\s*(gb\/s|gbps|mb\/s|mbps|kb\/s|kbps)/i,
        /"upload(?:_speed|Speed|Mbps)?"\s*:\s*"?(\d+(?:\.\d+)?)"?/i,
      ]) ?? 0;

    const pingMatch =
      corpus.match(/(?:latency|latencia|ping)[^0-9]{0,20}(\d+(?:[.,]\d+)?)\s*ms/i) ||
      corpus.match(/"(?:latency|ping)"\s*:\s*"?(\d+(?:\.\d+)?)"?/i);
    const latencyMs = pingMatch ? Number(pingMatch[1].replace(',', '.')) : null;

    const ispMatch =
      corpus.match(/(?:isp|provider|operador|proveedor)[^A-Za-z0-9]{1,12}([A-Za-z0-9 ._-]{2,48})/i) ||
      corpus.match(/"(?:isp|isp_name|operator)"\s*:\s*"([^"]{2,60})"/i);
    const serverMatch =
      corpus.match(/(?:server|servidor)[^A-Za-z0-9]{1,12}([A-Za-z0-9 ,._-]{2,48})/i) ||
      corpus.match(/"(?:server|server_name|city)"\s*:\s*"([^"]{2,60})"/i);

    const idMatch = cleanUrl.match(/\/(?:r|result)\/([A-Za-z0-9_-]+)/i);
    const parsedId = idMatch?.[1] || cleanUrl.replace(/^https?:\/\//i, '').slice(0, 36);

    const providerLabel =
      provider === 'nperf' ? 'nPerf' : provider === 'fast' ? 'Fast.com' : new URL(cleanUrl).hostname;

    if (dlMbps === 0 && ulMbps === 0 && latencyMs === null) {
      return {
        ok: false,
        elapsedMs: Date.now() - startedAt,
        error: tr(
          lang,
          `No se pudieron extraer métricas públicas desde ${providerLabel}. Verificá que sea un enlace de resultado compartido (p. ej. nperf.com/r/... o speedtest.net/result/...).`,
          `Could not extract public metrics from ${providerLabel}. Make sure it is a shared result link (e.g. nperf.com/r/... or speedtest.net/result/...).`,
        ),
      };
    }

    return {
      ok: true,
      elapsedMs: Date.now() - startedAt,
      data: {
        provider,
        providerLabel,
        id: parsedId,
        resultUrl: cleanUrl,
        apiUrl: cleanUrl,
        dateUnix: Math.floor(Date.now() / 1000),
        dateIso: new Date().toISOString(),
        downloadKbps: Math.round(dlMbps * 1000),
        downloadMbps: dlMbps,
        uploadKbps: Math.round(ulMbps * 1000),
        uploadMbps: ulMbps,
        latencyMs: Number.isFinite(latencyMs) ? latencyMs : null,
        idleLatencyMs: Number.isFinite(latencyMs) ? latencyMs : null,
        downloadLatencyMs: null,
        uploadLatencyMs: null,
        ispName: ispMatch?.[1]?.trim() || '—',
        displayProviderName: ispMatch?.[1]?.trim() || '—',
        serverName: serverMatch?.[1]?.trim() || '—',
        sponsorName: providerLabel,
        sponsorUrl: null,
        connectionIcon: /wifi|wireless|inal/i.test(corpus) ? 'wireless' : /ether|wired|cable/i.test(corpus) ? 'wired' : 'unknown',
        connectionMode: 'multi',
        rawJson: {
          provider: providerLabel,
          url: cleanUrl,
          title: ogTitle,
          description: ogDesc,
          downloadMbps: dlMbps,
          uploadMbps: ulMbps,
          latencyMs,
        },
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      elapsedMs: Date.now() - startedAt,
      error: tr(lang, `No se pudo consultar ${cleanUrl} (${msg}).`, `Could not fetch ${cleanUrl} (${msg}).`),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runSpeedtestLookup(
  rawIdOrUrl: string,
  lang: AppLanguage = 'es',
): Promise<SpeedtestLookupResult> {
  const startedAt = Date.now();
  const trimmed = (rawIdOrUrl || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      elapsedMs: 0,
      error: tr(
        lang,
        'Ingresá un ID de Speedtest (ej: 19999339324) o una URL de resultado (Speedtest.net, nPerf, Fast.com, etc.).',
        'Enter a Speedtest ID (e.g. 19999339324) or a result URL (Speedtest.net, nPerf, Fast.com, etc.).',
      ),
    };
  }

  // Detect nPerf / Fast.com / other speedtest result URLs
  if (/nperf\.com/i.test(trimmed) || /^nperf:/i.test(trimmed)) {
    return runNperfOrGenericSpeedLookup(trimmed, 'nperf', lang, startedAt);
  }
  if (/fast\.com/i.test(trimmed)) {
    return runNperfOrGenericSpeedLookup(trimmed, 'fast', lang, startedAt);
  }
  if (/^https?:\/\//i.test(trimmed) && !/speedtest\.net/i.test(trimmed)) {
    return runNperfOrGenericSpeedLookup(trimmed, 'generic', lang, startedAt);
  }

  const id = extractSpeedtestId(trimmed);
  if (!id) {
    return {
      ok: false,
      elapsedMs: Date.now() - startedAt,
      error: tr(
        lang,
        'Ingresá un ID numérico válido de Speedtest (ej: 19999339324) o pegá la URL completa del resultado (Speedtest.net, nPerf, Fast.com).',
        'Enter a valid numeric Speedtest ID (e.g. 19999339324) or paste the full result URL (Speedtest.net, nPerf, Fast.com).',
      ),
    };
  }

  const apiUrl = `https://www.speedtest.net/api/result/${id}`;
  const resultUrl = `https://www.speedtest.net/result/${id}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);
  try {
    const res = await fetch(apiUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
        Accept: 'application/json, text/plain, */*',
        Referer: resultUrl,
      },
    });

    if (res.status === 404) {
      return {
        ok: false,
        elapsedMs: Date.now() - startedAt,
        error: tr(
          lang,
          `No se encontró ningún test de Speedtest con el ID ${id}.`,
          `No Speedtest result was found for ID ${id}.`,
        ),
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        elapsedMs: Date.now() - startedAt,
        error: tr(
          lang,
          `Speedtest.net respondió con error HTTP ${res.status}.`,
          `Speedtest.net returned HTTP ${res.status}.`,
        ),
      };
    }

    const raw = (await res.json()) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object' || (!raw.id && !raw.download && !raw.upload)) {
      return {
        ok: false,
        elapsedMs: Date.now() - startedAt,
        error: tr(
          lang,
          'La respuesta de Speedtest.net no contiene datos de resultado válidos.',
          'Speedtest.net response did not contain valid result data.',
        ),
      };
    }

    const downloadKbps = Number(raw.download) || 0;
    const uploadKbps = Number(raw.upload) || 0;
    const dateUnix = Number(raw.date) || 0;
    const additionalServers = Array.isArray(raw.additional_servers)
      ? raw.additional_servers.map((s) => (typeof s === 'string' ? s : JSON.stringify(s)))
      : [];

    const data: SpeedtestResultData = {
      provider: 'speedtest',
      providerLabel: 'Speedtest.net',
      id: String(raw.id || id),
      resultUrl,
      apiUrl,
      dateUnix,
      dateIso: dateUnix > 0 ? new Date(dateUnix * 1000).toISOString() : '',
      downloadKbps,
      downloadMbps: Math.round((downloadKbps / 1000) * 100) / 100,
      uploadKbps,
      uploadMbps: Math.round((uploadKbps / 1000) * 100) / 100,
      latencyMs: toNullableNumber(raw.latency),
      idleLatencyMs: toNullableNumber(raw.idle_latency),
      downloadLatencyMs: toNullableNumber(raw.download_latency),
      uploadLatencyMs: toNullableNumber(raw.upload_latency),
      ispName: String(raw.isp_name || raw.display_provider_name || '—'),
      displayProviderName: String(raw.display_provider_name || raw.isp_name || '—'),
      serverName: String(raw.server_name || '—'),
      sponsorName: String(raw.sponsor_name || '—'),
      sponsorUrl: raw.sponsor_url ? String(raw.sponsor_url) : null,
      connectionIcon: String(raw.connection_icon || 'unknown'),
      connectionMode: String(raw.connection_mode || 'unknown'),
      additionalServers,
      rawJson: raw,
    };

    return {
      ok: true,
      data,
      elapsedMs: Date.now() - startedAt,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      elapsedMs: Date.now() - startedAt,
      error: tr(
        lang,
        `No se pudo consultar Speedtest.net (${msg}).`,
        `Could not query Speedtest.net (${msg}).`,
      ),
    };
  } finally {
    clearTimeout(timer);
  }
}
