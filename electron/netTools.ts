import { ChildProcess, execFile, spawn } from 'child_process';
import dns from 'dns';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import readline from 'readline';
import type {
  AppLanguage,
  DnsLookupRequest,
  DnsLookupResult,
  DnsRecordRow,
  IpScanRequest,
  LocalNetInterface,
  NetToolsEvent,
  PingRequest,
  PortScanRequest,
  TracertRequest,
} from '../shared/types';
import { tr } from '../shared/i18n';

const WELL_KNOWN_PORTS: Record<number, string> = {
  20: 'FTP-Data',
  21: 'FTP',
  22: 'SSH',
  23: 'Telnet',
  25: 'SMTP',
  53: 'DNS',
  67: 'DHCP',
  69: 'TFTP',
  80: 'HTTP',
  110: 'POP3',
  123: 'NTP',
  135: 'MS-RPC',
  139: 'NetBIOS',
  143: 'IMAP',
  161: 'SNMP',
  179: 'BGP',
  443: 'HTTPS',
  445: 'SMB',
  500: 'IKE/IPsec',
  554: 'RTSP',
  587: 'SMTP-TLS',
  636: 'LDAPS',
  830: 'NETCONF',
  993: 'IMAPS',
  995: 'POP3S',
  1194: 'OpenVPN',
  1433: 'MSSQL',
  1723: 'PPTP',
  1812: 'RADIUS',
  2000: 'MikroTik BTest',
  3000: 'Grafana/Web',
  3306: 'MySQL',
  3389: 'RDP',
  5060: 'SIP',
  5432: 'PostgreSQL',
  5900: 'VNC',
  6379: 'Redis',
  8000: 'HTTP-Alt',
  8006: 'Proxmox',
  8080: 'HTTP-Proxy',
  8081: 'HTTP-Alt',
  8291: 'WinBox',
  8443: 'HTTPS-Alt',
  8728: 'RouterOS API',
  8729: 'RouterOS API-SSL',
  8888: 'HTTP-Alt',
  9090: 'Prometheus/Web',
  9100: 'Print/Raw',
  10001: 'Ubiquiti',
};

// Compact OUI prefix table focused on ISP / networking / enterprise hardware
const OUI_VENDORS: Record<string, string> = {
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
  // Cambium / Mimosa
  '00:04:56': 'Cambium',
  '58:C1:7A': 'Cambium',
  'BC:E6:7C': 'Cambium',
  '20:B5:C6': 'Mimosa',
  // Huawei / ZTE / FiberHome (OLT / ONT)
  '00:E0:FC': 'Huawei',
  '04:F9:38': 'Huawei',
  '28:6E:D4': 'Huawei',
  '48:46:FB': 'Huawei',
  '54:25:EA': 'Huawei',
  '70:72:3C': 'Huawei',
  '80:B6:86': 'Huawei',
  'AC:E2:15': 'Huawei',
  'CC:A2:23': 'Huawei',
  'E4:68:A3': 'Huawei',
  '00:19:C6': 'ZTE',
  '2C:95:7F': 'ZTE',
  '34:4B:50': 'ZTE',
  '54:22:F8': 'ZTE',
  '68:1A:B2': 'ZTE',
  '74:A7:8E': 'ZTE',
  'D0:15:4A': 'ZTE',
  '00:0A:C2': 'FiberHome',
  '4C:1B:86': 'FiberHome',
  '70:F9:6D': 'FiberHome',
  // TP-Link / Mercusys / Tenda / D-Link
  '14:CC:20': 'TP-Link',
  '1C:3B:F3': 'TP-Link',
  '50:C7:BF': 'TP-Link',
  '60:E3:27': 'TP-Link',
  '74:DA:88': 'TP-Link',
  '98:DA:C4': 'TP-Link',
  'A4:2B:B0': 'TP-Link',
  'B0:4E:26': 'TP-Link',
  'C0:25:E9': 'TP-Link',
  'D8:0D:17': 'TP-Link',
  'E8:DE:27': 'TP-Link',
  'F4:F2:6D': 'TP-Link',
  'C8:3A:35': 'Tenda',
  'CC:2D:21': 'Tenda',
  '00:1B:11': 'D-Link',
  '1C:7E:E5': 'D-Link',
  // Cisco / Juniper / Fortinet / Aruba
  '00:00:0C': 'Cisco',
  '00:1B:D5': 'Cisco',
  '00:26:99': 'Cisco',
  '2C:54:2D': 'Cisco',
  '68:BD:AB': 'Cisco',
  '00:05:85': 'Juniper',
  '2C:6B:F5': 'Juniper',
  '00:09:0F': 'Fortinet',
  '70:4C:A5': 'Fortinet',
  '90:6C:AC': 'Fortinet',
  '00:0B:86': 'Aruba',
  '24:DE:C6': 'Aruba',
  // Virtual / Servers / Common NICs
  '00:50:56': 'VMware',
  '00:0C:29': 'VMware',
  '08:00:27': 'VirtualBox',
  '52:54:00': 'QEMU/KVM',
  'BC:24:11': 'Proxmox',
  '00:15:5D': 'Hyper-V',
  'B8:27:EB': 'Raspberry Pi',
  'DC:A6:32': 'Raspberry Pi',
  'E4:5F:01': 'Raspberry Pi',
  '2C:CF:67': 'Raspberry Pi',
  '00:1B:21': 'Intel',
  '3C:FD:FE': 'Intel',
  'A0:36:9F': 'Intel',
  '00:E0:4C': 'Realtek',
  '52:54:05': 'Realtek',
  '18:66:DA': 'Dell',
  'D4:BE:D9': 'Dell',
  '3C:D9:2B': 'HP',
  '9C:8E:99': 'HP',
  '00:25:90': 'Supermicro',
  'AC:1F:6B': 'Supermicro',
  // Cameras
  '28:57:BE': 'Hikvision',
  '44:19:B6': 'Hikvision',
  'C0:56:E3': 'Hikvision',
  '3C:EF:8C': 'Dahua',
  'A0:BD:1D': 'Dahua',
};

function lookupMacVendor(mac: string): string {
  if (!mac || mac.length < 8) return '';
  const prefix = mac.slice(0, 8).toUpperCase();
  return OUI_VENDORS[prefix] || '';
}

function san(v: unknown): string {
  return String(v ?? '')
    .replace(/\|/g, '/')
    .replace(/[\r\n]/g, ' ')
    .trim();
}

function ipv4ToUint(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let val = 0;
  for (const p of parts) {
    const n = Number(p);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    val = ((val << 8) | n) >>> 0;
  }
  return val;
}

function uintToIpv4(val: number): string {
  return [(val >>> 24) & 255, (val >>> 16) & 255, (val >>> 8) & 255, val & 255].join('.');
}

function computeIpv4Range(address: string, netmask: string): { rangeStart?: string; rangeEnd?: string } {
  const ipNum = ipv4ToUint(address);
  const maskNum = ipv4ToUint(netmask);
  if (ipNum === null || maskNum === null) return {};

  const network = (ipNum & maskNum) >>> 0;
  const broadcast = (network | (~maskNum >>> 0)) >>> 0;
  const hostCount = broadcast - network;

  // For /32 point-to-point VPN interfaces or huge subnets (> /22), default range to the local /24 around the IP
  if (hostCount === 0 || hostCount > 1024) {
    const localNet24 = (ipNum & 0xffffff00) >>> 0;
    return {
      rangeStart: uintToIpv4((localNet24 + 1) >>> 0),
      rangeEnd: uintToIpv4((localNet24 + 254) >>> 0),
    };
  }

  if (hostCount <= 2) {
    return { rangeStart: uintToIpv4(network), rangeEnd: uintToIpv4(broadcast) };
  }

  return {
    rangeStart: uintToIpv4((network + 1) >>> 0),
    rangeEnd: uintToIpv4((broadcast - 1) >>> 0),
  };
}

export function getLocalNetworkInterfaces(): LocalNetInterface[] {
  const ifaces = os.networkInterfaces();
  const list: LocalNetInterface[] = [];

  for (const [name, entries] of Object.entries(ifaces)) {
    if (!entries) continue;
    for (const info of entries) {
      const family: 'IPv4' | 'IPv6' = info.family === 'IPv6' ? 'IPv6' : 'IPv4';
      // Skip IPv6 link-local (fe80::) unless needed — keep useful global/ULA IPv6 and all IPv4
      if (family === 'IPv6' && info.address.toLowerCase().startsWith('fe80:')) {
        continue;
      }
      const range = family === 'IPv4' && !info.internal ? computeIpv4Range(info.address, info.netmask) : {};
      list.push({
        name,
        address: info.address,
        family,
        netmask: info.netmask,
        cidr: info.cidr ?? null,
        mac: info.mac || '',
        internal: info.internal,
        ...range,
      });
    }
  }

  // Sort: external IPv4 first, then external IPv6, then loopback
  list.sort((a, b) => {
    if (a.internal !== b.internal) return a.internal ? 1 : -1;
    if (a.family !== b.family) return a.family === 'IPv4' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return list;
}

export async function runDnsLookup(req: DnsLookupRequest, lang: AppLanguage = 'es'): Promise<DnsLookupResult> {
  const target = (req.target || '').trim();
  const dnsServer = (req.dnsServer || '').trim();
  const startedAt = Date.now();
  const sysLabel = tr(lang, 'Sistema', 'System');

  if (!target) {
    return {
      ok: false,
      target: '',
      dnsServer: dnsServer || sysLabel,
      elapsedMs: 0,
      records: [],
      error: tr(lang, 'Ingresa un dominio o dirección IP.', 'Enter a domain or IP address.'),
    };
  }

  const resolver = new dns.promises.Resolver();
  if (dnsServer) {
    try {
      resolver.setServers([dnsServer]);
    } catch {
      return {
        ok: false,
        target,
        dnsServer,
        elapsedMs: Date.now() - startedAt,
        records: [],
        error: tr(lang, `Servidor DNS inválido: ${dnsServer}`, `Invalid DNS server: ${dnsServer}`),
      };
    }
  }

  const effectiveServer = dnsServer || resolver.getServers()[0] || sysLabel;
  const records: DnsRecordRow[] = [];
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(target) || target.includes(':');

  const safeRun = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch {
      // Ignore individual missing record types during ALL queries
    }
  };

  try {
    if (req.recordType === 'PTR' || (req.recordType === 'ALL' && isIp)) {
      const names = await resolver.reverse(target);
      for (const n of names) records.push({ type: 'PTR', value: n });
    } else if (req.recordType === 'ALL') {
      await Promise.all([
        safeRun(async () => {
          const res = await resolver.resolve4(target, { ttl: true });
          for (const r of res) records.push({ type: 'A', value: r.address, extra: `TTL ${r.ttl}s` });
        }),
        safeRun(async () => {
          const res = await resolver.resolve6(target, { ttl: true });
          for (const r of res) records.push({ type: 'AAAA', value: r.address, extra: `TTL ${r.ttl}s` });
        }),
        safeRun(async () => {
          const res = await resolver.resolveCname(target);
          for (const r of res) records.push({ type: 'CNAME', value: r });
        }),
        safeRun(async () => {
          const res = await resolver.resolveMx(target);
          res.sort((a, b) => a.priority - b.priority);
          for (const r of res) records.push({ type: 'MX', value: r.exchange, extra: tr(lang, `Prioridad ${r.priority}`, `Priority ${r.priority}`) });
        }),
        safeRun(async () => {
          const res = await resolver.resolveNs(target);
          for (const r of res) records.push({ type: 'NS', value: r });
        }),
        safeRun(async () => {
          const res = await resolver.resolveTxt(target);
          for (const chunks of res) records.push({ type: 'TXT', value: chunks.join('') });
        }),
        safeRun(async () => {
          const soa = await resolver.resolveSoa(target);
          records.push({
            type: 'SOA',
            value: `${soa.nsname} (${soa.hostmaster})`,
            extra: `Serial ${soa.serial}`,
          });
        }),
      ]);
    } else if (req.recordType === 'A') {
      const res = await resolver.resolve4(target, { ttl: true });
      for (const r of res) records.push({ type: 'A', value: r.address, extra: `TTL ${r.ttl}s` });
    } else if (req.recordType === 'AAAA') {
      const res = await resolver.resolve6(target, { ttl: true });
      for (const r of res) records.push({ type: 'AAAA', value: r.address, extra: `TTL ${r.ttl}s` });
    } else if (req.recordType === 'CNAME') {
      const res = await resolver.resolveCname(target);
      for (const r of res) records.push({ type: 'CNAME', value: r });
    } else if (req.recordType === 'MX') {
      const res = await resolver.resolveMx(target);
      res.sort((a, b) => a.priority - b.priority);
      for (const r of res) records.push({ type: 'MX', value: r.exchange, extra: tr(lang, `Prioridad ${r.priority}`, `Priority ${r.priority}`) });
    } else if (req.recordType === 'NS') {
      const res = await resolver.resolveNs(target);
      for (const r of res) records.push({ type: 'NS', value: r });
    } else if (req.recordType === 'TXT') {
      const res = await resolver.resolveTxt(target);
      for (const chunks of res) records.push({ type: 'TXT', value: chunks.join('') });
    } else if (req.recordType === 'SOA') {
      const soa = await resolver.resolveSoa(target);
      records.push({
        type: 'SOA',
        value: `${soa.nsname} (${soa.hostmaster})`,
        extra: `Serial ${soa.serial} · Refresh ${soa.refresh}s`,
      });
    }

    if (records.length === 0) {
      return {
        ok: false,
        target,
        dnsServer: effectiveServer,
        elapsedMs: Date.now() - startedAt,
        records: [],
        error: tr(
          lang,
          `No se encontraron registros ${req.recordType} para ${target}.`,
          `No ${req.recordType} records found for ${target}.`,
        ),
      };
    }

    return {
      ok: true,
      target,
      dnsServer: effectiveServer,
      elapsedMs: Date.now() - startedAt,
      records,
    };
  } catch (err) {
    return {
      ok: false,
      target,
      dnsServer: effectiveServer,
      elapsedMs: Date.now() - startedAt,
      records: [],
      error: err instanceof Error ? err.message : tr(lang, 'Error consultando DNS.', 'Error querying DNS.'),
    };
  }
}

export class NetToolsManager {
  private proc: ChildProcess | null = null;
  private ready = false;
  private pendingLines: string[] = [];
  private onEvent: (ev: NetToolsEvent) => void;
  private getLang: () => AppLanguage;
  private jobCounter = 0;
  private linuxJobs = new Map<string, { cancelled: boolean; child?: ChildProcess }>();

  constructor(onEvent: (ev: NetToolsEvent) => void, getLang?: () => AppLanguage) {
    this.onEvent = onEvent;
    this.getLang = getLang || (() => 'es');
  }

  private getProbeExePath(): string {
    const candidates = [
      path.join(process.resourcesPath || '', 'assets', 'NetProbe.exe'),
      path.join(__dirname, '..', '..', 'assets', 'NetProbe.exe'),
    ];
    for (const c of candidates) {
      if (c && fs.existsSync(c)) return c;
    }
    return '';
  }

  private ensureProc(): { ok: boolean; error?: string } {
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) {
      return { ok: true };
    }

    const exePath = this.getProbeExePath();
    if (!exePath) {
      return {
        ok: false,
        error: tr(
          this.getLang(),
          'No se encontró el motor nativo NetProbe.exe en assets/.',
          'Native engine NetProbe.exe was not found in assets/.',
        ),
      };
    }

    this.ready = false;
    this.proc = spawn(exePath, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });

    if (this.proc.stdout) {
      const rl = readline.createInterface({ input: this.proc.stdout });
      rl.on('line', (line) => this.handleLine(line.trim()));
    }

    this.proc.on('exit', () => {
      this.proc = null;
      this.ready = false;
    });

    return { ok: true };
  }

  private sendCommand(line: string): { ok: boolean; error?: string } {
    const ensured = this.ensureProc();
    if (!ensured.ok) return ensured;

    if (!this.ready) {
      this.pendingLines.push(line);
      return { ok: true };
    }

    try {
      this.proc?.stdin?.write(`${line}\n`);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : tr(this.getLang(), 'Error comunicando con NetProbe.', 'Error communicating with NetProbe.'),
      };
    }
  }

  private nextJobId(prefix: string, requested?: string): string {
    if (requested && requested.trim()) return san(requested);
    this.jobCounter += 1;
    return `${prefix}-${Date.now()}-${this.jobCounter}`;
  }

  private parsePortsCsv(portsCsv: string): number[] {
    const out = new Set<number>();
    for (const raw of (portsCsv || '').split(/[,\s;]+/)) {
      const token = raw.trim();
      if (!token) continue;
      const range = /^(\d+)-(\d+)$/.exec(token);
      if (range) {
        const a = Math.max(1, Math.min(65535, Number(range[1])));
        const b = Math.max(1, Math.min(65535, Number(range[2])));
        for (let p = Math.min(a, b); p <= Math.max(a, b) && out.size < 4096; p++) {
          out.add(p);
        }
      } else {
        const n = Number(token);
        if (Number.isInteger(n) && n >= 1 && n <= 65535) out.add(n);
      }
    }
    return Array.from(out).sort((a, b) => a - b);
  }

  private probeTcpPort(
    host: string,
    port: number,
    timeoutMs: number,
    grabBanner: boolean,
  ): Promise<{ state: 'open' | 'closed' | 'timeout'; rttMs: number; banner: string }> {
    return new Promise((resolve) => {
      const start = Date.now();
      const sock = new net.Socket();
      let settled = false;
      let banner = '';
      const finish = (state: 'open' | 'closed' | 'timeout') => {
        if (settled) return;
        settled = true;
        try {
          sock.destroy();
        } catch {}
        resolve({ state, rttMs: Math.max(1, Date.now() - start), banner: banner.trim().slice(0, 120) });
      };

      sock.setTimeout(timeoutMs);
      sock.on('timeout', () => finish('timeout'));
      sock.on('error', (err: NodeJS.ErrnoException) => {
        if (err?.code === 'ECONNREFUSED') finish('closed');
        else finish('timeout');
      });
      sock.connect(port, host, () => {
        if (!grabBanner) {
          finish('open');
          return;
        }
        const bannerTimer = setTimeout(() => finish('open'), Math.min(500, timeoutMs));
        sock.once('data', (chunk) => {
          clearTimeout(bannerTimer);
          banner = chunk.toString('utf-8').replace(/[\r\n\x00-\x1f]+/g, ' ');
          finish('open');
        });
      });
    });
  }

  private readLinuxArpTable(): Map<string, string> {
    const map = new Map<string, string>();
    try {
      const raw = fs.readFileSync('/proc/net/arp', 'utf-8');
      for (const line of raw.split(/\r?\n/).slice(1)) {
        const cols = line.trim().split(/\s+/);
        if (cols.length >= 4 && cols[3] && cols[3] !== '00:00:00:00:00:00') {
          map.set(cols[0], cols[3].toUpperCase());
        }
      }
    } catch {
      // ignore if /proc/net/arp unavailable
    }
    return map;
  }

  private runLinuxPing(jobId: string, req: PingRequest): void {
    const state: { cancelled: boolean; child?: ChildProcess } = { cancelled: false };
    this.linuxJobs.set(jobId, state);

    const target = san(req.target);
    const count = Math.max(0, Math.round(req.count || 0));
    const intervalSec = Math.max(0.2, Math.round(req.intervalMs || 1000) / 1000);
    const timeoutSec = Math.max(1, Math.ceil((req.timeoutMs || 2000) / 1000));
    const size = Math.max(0, Math.min(65500, Math.round(req.size ?? 32)));
    const ttl = Math.max(1, Math.min(255, Math.round(req.ttl || 128)));

    const args: string[] = ['-n', '-i', String(intervalSec), '-W', String(timeoutSec), '-s', String(size), '-t', String(ttl)];
    if (count > 0) args.push('-c', String(count));
    if (req.dontFragment) args.push('-M', 'do');
    if (req.ipVersion === '4') args.push('-4');
    else if (req.ipVersion === '6') args.push('-6');
    if (req.sourceAddress?.trim()) args.push('-I', san(req.sourceAddress));
    args.push(target);

    const child = spawn('ping', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    state.child = child;

    let started = false;
    let resolvedIp = target;
    let seq = 0;
    let sent = 0;
    let received = 0;
    const rtts: number[] = [];

    const emitStart = (ip: string, host: string) => {
      if (started) return;
      started = true;
      resolvedIp = ip || target;
      this.onEvent({ kind: 'ping-start', jobId, resolvedIp, hostname: host || target, size });
    };

    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', (line) => {
      if (state.cancelled) return;
      const hdr = /^PING\s+([^\s]+)\s+\(([^)]+)\)/.exec(line);
      if (hdr) {
        emitStart(hdr[2], hdr[1]);
        return;
      }
      const reply = /(\d+)\s+bytes\s+from\s+([^\s:]+):.*icmp_seq=(\d+)\s+ttl=(\d+)\s+time=([\d.]+)/i.exec(line);
      if (reply) {
        emitStart(reply[2], target);
        seq = Number(reply[3]) || seq + 1;
        sent = Math.max(sent + 1, seq);
        received += 1;
        const rtt = Number(reply[5]) || 0;
        rtts.push(rtt);
        this.onEvent({
          kind: 'ping-reply',
          jobId,
          seq,
          ok: true,
          replyIp: reply[2],
          bytes: Number(reply[1]) || size,
          rttMs: rtt,
          ttl: Number(reply[4]) || 0,
          statusCode: 0,
          statusText: 'OK',
          timestamp: Date.now(),
        });
        return;
      }
      if (/no answer yet|100% packet loss|unreachable|timed out/i.test(line)) {
        emitStart(resolvedIp, target);
        seq += 1;
        sent += 1;
        this.onEvent({
          kind: 'ping-reply',
          jobId,
          seq,
          ok: false,
          replyIp: resolvedIp,
          bytes: 0,
          rttMs: 0,
          ttl: 0,
          statusCode: 11010,
          statusText: line.trim(),
          timestamp: Date.now(),
        });
      }
    });

    let errText = '';
    child.stderr?.on('data', (c) => {
      errText += String(c);
    });
    child.on('error', (err) => {
      this.linuxJobs.delete(jobId);
      this.onEvent({ kind: 'ping-error', jobId, message: err.message });
    });
    child.on('close', () => {
      this.linuxJobs.delete(jobId);
      if (!started && errText.trim()) {
        this.onEvent({ kind: 'ping-error', jobId, message: errText.trim() });
        return;
      }
      const minMs = rtts.length ? Math.min(...rtts) : 0;
      const maxMs = rtts.length ? Math.max(...rtts) : 0;
      const avgMs = rtts.length ? rtts.reduce((a, b) => a + b, 0) / rtts.length : 0;
      let jitterSum = 0;
      for (let i = 1; i < rtts.length; i++) jitterSum += Math.abs(rtts[i] - rtts[i - 1]);
      const jitterMs = rtts.length > 1 ? jitterSum / (rtts.length - 1) : 0;
      const finalSent = Math.max(sent, count > 0 && !state.cancelled ? count : received);
      this.onEvent({
        kind: 'ping-done',
        jobId,
        sent: finalSent,
        received,
        lost: Math.max(0, finalSent - received),
        minMs: Math.round(minMs * 100) / 100,
        avgMs: Math.round(avgMs * 100) / 100,
        maxMs: Math.round(maxMs * 100) / 100,
        jitterMs: Math.round(jitterMs * 100) / 100,
      });
    });
  }

  private runLinuxTracert(jobId: string, req: TracertRequest): void {
    const state: { cancelled: boolean; child?: ChildProcess } = { cancelled: false };
    this.linuxJobs.set(jobId, state);

    const target = san(req.target);
    const maxHops = Math.max(1, Math.min(64, Math.round(req.maxHops || 30)));
    const probes = Math.max(1, Math.min(6, Math.round(req.probesPerHop || 3)));
    const timeoutSec = Math.max(1, Math.ceil((req.timeoutMs || 1500) / 1000));

    const tryTraceroute = (cmd: string, args: string[], fallback?: () => void) => {
      const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      state.child = child;
      let started = false;
      let resolvedIp = target;
      let lastHop = 0;
      let reached = false;
      let errored = false;

      child.on('error', () => {
        errored = true;
        if (fallback) {
          fallback();
        } else {
          this.linuxJobs.delete(jobId);
          this.onEvent({
            kind: 'trace-error',
            jobId,
            message: tr(this.getLang(), 'No se encontró traceroute ni tracepath en el sistema.', 'Neither traceroute nor tracepath was found on this system.'),
          });
        }
      });

      const rl = readline.createInterface({ input: child.stdout });
      rl.on('line', (line) => {
        if (state.cancelled) return;
        const hdr = /^traceroute\s+to\s+([^\s]+)\s+\(([^)]+)\)/i.exec(line);
        if (hdr) {
          started = true;
          resolvedIp = hdr[2];
          this.onEvent({ kind: 'trace-start', jobId, resolvedIp, hostname: hdr[1], maxHops });
          return;
        }
        const hopMatch = /^\s*(\d+)[:\s]+(.+)$/.exec(line);
        if (!hopMatch) return;
        if (!started) {
          started = true;
          this.onEvent({ kind: 'trace-start', jobId, resolvedIp, hostname: target, maxHops });
        }
        const hop = Number(hopMatch[1]) || 0;
        if (hop <= 0) return;
        lastHop = Math.max(lastHop, hop);
        const body = hopMatch[2].trim();
        const ipMatch = /\b(\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f:]+:[0-9a-f:]+)\b/i.exec(body);
        const rttMatch = /([\d.]+)\s*ms/i.exec(body);
        const replyIp = ipMatch ? ipMatch[1] : '';
        const ok = Boolean(replyIp && rttMatch);
        if (replyIp && replyIp === resolvedIp) reached = true;
        this.onEvent({
          kind: 'trace-probe',
          jobId,
          hop,
          probeIdx: 0,
          ok,
          reached: Boolean(replyIp && replyIp === resolvedIp),
          replyIp,
          rttMs: rttMatch ? Number(rttMatch[1]) : 0,
          statusCode: ok ? 0 : 11010,
          statusText: ok ? 'OK' : 'Timeout',
        });
      });

      child.on('close', () => {
        if (errored) return;
        this.linuxJobs.delete(jobId);
        if (!started) {
          this.onEvent({ kind: 'trace-start', jobId, resolvedIp, hostname: target, maxHops });
        }
        this.onEvent({ kind: 'trace-done', jobId, reached, totalHops: lastHop });
      });
    };

    const trArgs = ['-n', '-m', String(maxHops), '-q', String(probes), '-w', String(timeoutSec), target];
    tryTraceroute('traceroute', trArgs, () => {
      tryTraceroute('tracepath', ['-n', '-m', String(maxHops), target]);
    });
  }

  private runLinuxPortScan(jobId: string, req: PortScanRequest): void {
    const state = { cancelled: false };
    this.linuxJobs.set(jobId, state);

    void (async () => {
      const target = san(req.target);
      const ports = this.parsePortsCsv(req.portsCsv);
      const timeoutMs = Math.max(100, Math.round(req.timeoutMs || 1200));
      const startedAt = Date.now();
      let resolvedIp = target;
      try {
        const res = await dns.promises.lookup(target);
        resolvedIp = res.address;
      } catch {
        // use raw target
      }

      this.onEvent({ kind: 'port-start', jobId, resolvedIp, totalPorts: ports.length });
      let openCount = 0;
      const concurrency = 48;
      let idx = 0;

      const worker = async () => {
        while (!state.cancelled && idx < ports.length) {
          const port = ports[idx++];
          const r = await this.probeTcpPort(resolvedIp, port, timeoutMs, Boolean(req.grabBanner));
          if (state.cancelled) return;
          if (r.state === 'open') openCount += 1;
          this.onEvent({
            kind: 'port-result',
            jobId,
            port,
            state: r.state,
            rttMs: r.rttMs,
            service: WELL_KNOWN_PORTS[port] || '',
            banner: r.banner,
          });
        }
      };

      await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, ports.length)) }, () => worker()));
      this.linuxJobs.delete(jobId);
      this.onEvent({
        kind: 'port-done',
        jobId,
        openCount,
        totalPorts: ports.length,
        elapsedMs: Date.now() - startedAt,
      });
    })();
  }

  private runLinuxIpScan(jobId: string, req: IpScanRequest): void {
    const state = { cancelled: false };
    this.linuxJobs.set(jobId, state);

    void (async () => {
      const startNum = ipv4ToUint(san(req.startIp));
      const endNum = ipv4ToUint(san(req.endIp));
      if (startNum === null || endNum === null) {
        this.linuxJobs.delete(jobId);
        this.onEvent({ kind: 'scan-error', jobId, message: tr(this.getLang(), 'Rango IPv4 inválido.', 'Invalid IPv4 range.') });
        return;
      }
      const lo = Math.min(startNum, endNum);
      const hi = Math.max(startNum, endNum);
      const total = Math.min(4096, hi - lo + 1);
      const startedAt = Date.now();
      const ports = this.parsePortsCsv(req.portsCsv || '');
      const timeoutSec = Math.max(1, Math.ceil((req.timeoutMs || 600) / 1000));
      const portTimeoutMs = Math.max(80, Math.round(req.portTimeoutMs || 350));
      const pingCount = Math.max(1, Math.min(4, Math.round(req.pingCount || 1)));

      this.onEvent({ kind: 'scan-start', jobId, totalHosts: total, startIp: uintToIpv4(lo), endIp: uintToIpv4(lo + total - 1) });

      let scanned = 0;
      let aliveCount = 0;
      let cursor = 0;
      const concurrency = Math.max(1, Math.min(64, Math.round(req.threads || 32)));

      const pingHost = (ip: string): Promise<{ alive: boolean; rttMs: number; ttl: number }> =>
        new Promise((resolve) => {
          execFile('ping', ['-n', '-c', String(pingCount), '-W', String(timeoutSec), ip], { timeout: (timeoutSec + 2) * 1000 }, (err, stdout) => {
            if (err || !stdout) {
              resolve({ alive: false, rttMs: -1, ttl: 0 });
              return;
            }
            const m = /ttl=(\d+)\s+time=([\d.]+)/i.exec(stdout);
            resolve({ alive: true, rttMs: m ? Number(m[2]) : 1, ttl: m ? Number(m[1]) : 0 });
          });
        });

      const worker = async () => {
        while (!state.cancelled && cursor < total) {
          const ip = uintToIpv4((lo + cursor++) >>> 0);
          const pingRes = await pingHost(ip);
          if (state.cancelled) return;
          const openPorts: number[] = [];
          if (ports.length > 0 && (pingRes.alive || req.scanDeadPorts)) {
            for (const p of ports) {
              if (state.cancelled) return;
              const pr = await this.probeTcpPort(ip, p, portTimeoutMs, false);
              if (pr.state === 'open') openPorts.push(p);
            }
          }
          const alive = pingRes.alive || openPorts.length > 0;
          let hostname = '';
          if (alive && req.resolveHostnames) {
            try {
              const names = await dns.promises.reverse(ip);
              hostname = names[0] || '';
            } catch {}
          }
          const mac = alive && req.fetchMac ? this.readLinuxArpTable().get(ip) || '' : '';
          scanned += 1;
          if (alive) aliveCount += 1;

          if (alive || !req.aliveOnlyEmit) {
            this.onEvent({
              kind: 'scan-host',
              jobId,
              ip,
              alive,
              rttMs: pingRes.rttMs,
              ttl: pingRes.ttl,
              hostname,
              mac,
              vendor: lookupMacVendor(mac),
              openPorts,
              packets: pingRes.alive ? `${pingCount}/${pingCount}` : `0/${pingCount}`,
            });
          }
          this.onEvent({ kind: 'scan-progress', jobId, scanned, total, aliveCount });
        }
      };

      await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));
      this.linuxJobs.delete(jobId);
      this.onEvent({ kind: 'scan-done', jobId, scanned, total, aliveCount, elapsedMs: Date.now() - startedAt });
    })();
  }

  public startPing(req: PingRequest): { ok: boolean; jobId?: string; error?: string } {
    const jobId = this.nextJobId('ping', req.jobId);
    if (process.platform !== 'win32') {
      this.runLinuxPing(jobId, req);
      return { ok: true, jobId };
    }
    const cmd = [
      'PING',
      jobId,
      san(req.target),
      Math.max(0, Math.round(req.count || 0)),
      Math.max(50, Math.round(req.intervalMs || 1000)),
      Math.max(100, Math.round(req.timeoutMs || 2000)),
      Math.max(0, Math.min(65500, Math.round(req.size ?? 32))),
      Math.max(1, Math.min(255, Math.round(req.ttl || 128))),
      req.dontFragment ? 1 : 0,
      san(req.sourceAddress || ''),
      req.ipVersion || 'auto',
      req.resolveHostname ? 1 : 0,
    ].join('|');

    const res = this.sendCommand(cmd);
    return res.ok ? { ok: true, jobId } : res;
  }

  public startTracert(req: TracertRequest): { ok: boolean; jobId?: string; error?: string } {
    const jobId = this.nextJobId('trace', req.jobId);
    if (process.platform !== 'win32') {
      this.runLinuxTracert(jobId, req);
      return { ok: true, jobId };
    }
    const cmd = [
      'TRACERT',
      jobId,
      san(req.target),
      Math.max(1, Math.min(64, Math.round(req.maxHops || 30))),
      Math.max(1, Math.min(6, Math.round(req.probesPerHop || 3))),
      Math.max(150, Math.round(req.timeoutMs || 1500)),
      Math.max(0, Math.min(1472, Math.round(req.size ?? 32))),
      san(req.sourceAddress || ''),
      req.ipVersion || 'auto',
      req.resolveHostnames ? 1 : 0,
    ].join('|');

    const res = this.sendCommand(cmd);
    return res.ok ? { ok: true, jobId } : res;
  }

  public startIpScan(req: IpScanRequest): { ok: boolean; jobId?: string; error?: string } {
    const jobId = this.nextJobId('scan', req.jobId);
    if (process.platform !== 'win32') {
      this.runLinuxIpScan(jobId, req);
      return { ok: true, jobId };
    }
    const cmd = [
      'IPSCAN',
      jobId,
      san(req.startIp),
      san(req.endIp),
      Math.max(100, Math.round(req.timeoutMs || 600)),
      Math.max(1, Math.min(10, Math.round(req.pingCount || 1))),
      Math.max(0, Math.min(1472, Math.round(req.size ?? 32))),
      Math.max(1, Math.min(200, Math.round(req.threads || 64))),
      san(req.sourceAddress || ''),
      req.resolveHostnames ? 1 : 0,
      req.fetchMac ? 1 : 0,
      san(req.portsCsv || ''),
      Math.max(80, Math.round(req.portTimeoutMs || 350)),
      req.scanDeadPorts ? 1 : 0,
      req.aliveOnlyEmit ? 1 : 0,
    ].join('|');

    const res = this.sendCommand(cmd);
    return res.ok ? { ok: true, jobId } : res;
  }

  public startPortScan(req: PortScanRequest): { ok: boolean; jobId?: string; error?: string } {
    const jobId = this.nextJobId('port', req.jobId);
    if (process.platform !== 'win32') {
      this.runLinuxPortScan(jobId, req);
      return { ok: true, jobId };
    }
    const cmd = [
      'PORTSCAN',
      jobId,
      san(req.target),
      san(req.portsCsv),
      Math.max(100, Math.round(req.timeoutMs || 1200)),
      san(req.sourceAddress || ''),
      req.grabBanner ? 1 : 0,
    ].join('|');

    const res = this.sendCommand(cmd);
    return res.ok ? { ok: true, jobId } : res;
  }

  public stopJob(jobId: string): void {
    if (!jobId) return;
    const lx = this.linuxJobs.get(jobId);
    if (lx) {
      lx.cancelled = true;
      try {
        if (lx.child && !lx.child.killed) lx.child.kill('SIGTERM');
      } catch {}
      this.linuxJobs.delete(jobId);
      return;
    }
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) {
      this.sendCommand(`STOP|${san(jobId)}`);
    }
  }

  public dispose(): void {
    for (const [id, lx] of this.linuxJobs.entries()) {
      lx.cancelled = true;
      try {
        if (lx.child && !lx.child.killed) lx.child.kill('SIGTERM');
      } catch {}
      this.linuxJobs.delete(id);
    }
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.stdin?.write('QUIT\n');
      } catch {
        // ignore
      }
      setTimeout(() => {
        try {
          if (this.proc && !this.proc.killed) this.proc.kill();
        } catch {
          // ignore
        }
      }, 300);
    }
    this.proc = null;
    this.ready = false;
    this.pendingLines = [];
  }

  private handleLine(line: string): void {
    if (!line) return;
    const p = line.split('|');
    const tag = p[0];

    if (tag === 'PROBE_READY') {
      this.ready = true;
      const queued = this.pendingLines.splice(0, this.pendingLines.length);
      for (const q of queued) {
        try {
          this.proc?.stdin?.write(`${q}\n`);
        } catch {
          // ignore
        }
      }
      return;
    }

    switch (tag) {
      case 'PING_START':
        this.onEvent({
          kind: 'ping-start',
          jobId: p[1],
          resolvedIp: p[2] || '',
          hostname: p[3] || '',
          size: Number(p[4]) || 32,
        });
        break;

      case 'PING_REPLY':
        this.onEvent({
          kind: 'ping-reply',
          jobId: p[1],
          seq: Number(p[2]) || 0,
          ok: p[3] === '1',
          replyIp: p[4] || '',
          bytes: Number(p[5]) || 0,
          rttMs: Number(p[6]) || 0,
          ttl: Number(p[7]) || 0,
          statusCode: Number(p[8]) || 0,
          statusText: p[9] || '',
          timestamp: Date.now(),
        });
        break;

      case 'PING_DONE':
        this.onEvent({
          kind: 'ping-done',
          jobId: p[1],
          sent: Number(p[2]) || 0,
          received: Number(p[3]) || 0,
          lost: Number(p[4]) || 0,
          minMs: Number(p[5]) || 0,
          avgMs: Number(p[6]) || 0,
          maxMs: Number(p[7]) || 0,
          jitterMs: Number(p[8]) || 0,
        });
        break;

      case 'PING_ERROR':
        this.onEvent({
          kind: 'ping-error',
          jobId: p[1],
          message: p.slice(2).join('|') || tr(this.getLang(), 'Error en Ping', 'Ping error'),
        });
        break;

      case 'TRACE_START':
        this.onEvent({
          kind: 'trace-start',
          jobId: p[1],
          resolvedIp: p[2] || '',
          hostname: p[3] || '',
          maxHops: Number(p[4]) || 30,
        });
        break;

      case 'TRACE_PROBE':
        this.onEvent({
          kind: 'trace-probe',
          jobId: p[1],
          hop: Number(p[2]) || 0,
          probeIdx: Number(p[3]) || 0,
          ok: p[4] === '1',
          reached: p[5] === '1',
          replyIp: p[6] || '',
          rttMs: Number(p[7]) || 0,
          statusCode: Number(p[8]) || 0,
          statusText: p[9] || '',
        });
        break;

      case 'TRACE_HOST':
        this.onEvent({
          kind: 'trace-host',
          jobId: p[1],
          hop: Number(p[2]) || 0,
          replyIp: p[3] || '',
          hostname: p[4] || '',
        });
        break;

      case 'TRACE_DONE':
        this.onEvent({
          kind: 'trace-done',
          jobId: p[1],
          reached: p[2] === '1',
          totalHops: Number(p[3]) || 0,
        });
        break;

      case 'TRACE_ERROR':
        this.onEvent({
          kind: 'trace-error',
          jobId: p[1],
          message: p.slice(2).join('|') || tr(this.getLang(), 'Error en Tracert', 'Tracert error'),
        });
        break;

      case 'SCAN_START':
        this.onEvent({
          kind: 'scan-start',
          jobId: p[1],
          totalHosts: Number(p[2]) || 0,
          startIp: p[3] || '',
          endIp: p[4] || '',
        });
        break;

      case 'SCAN_HOST': {
        const mac = p[7] || '';
        const openPorts = (p[8] || '')
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isInteger(n) && n > 0);
        this.onEvent({
          kind: 'scan-host',
          jobId: p[1],
          ip: p[2] || '',
          alive: p[3] === '1',
          rttMs: Number(p[4]),
          ttl: Number(p[5]) || 0,
          hostname: p[6] || '',
          mac,
          vendor: lookupMacVendor(mac),
          openPorts,
          packets: p[9] || '',
        });
        break;
      }

      case 'SCAN_PROGRESS':
        this.onEvent({
          kind: 'scan-progress',
          jobId: p[1],
          scanned: Number(p[2]) || 0,
          total: Number(p[3]) || 0,
          aliveCount: Number(p[4]) || 0,
        });
        break;

      case 'SCAN_DONE':
        this.onEvent({
          kind: 'scan-done',
          jobId: p[1],
          scanned: Number(p[2]) || 0,
          total: Number(p[3]) || 0,
          aliveCount: Number(p[4]) || 0,
          elapsedMs: Number(p[5]) || 0,
        });
        break;

      case 'SCAN_ERROR':
        this.onEvent({
          kind: 'scan-error',
          jobId: p[1],
          message: p.slice(2).join('|') || tr(this.getLang(), 'Error en IP Scan', 'IP Scan error'),
        });
        break;

      case 'PORT_START':
        this.onEvent({
          kind: 'port-start',
          jobId: p[1],
          resolvedIp: p[2] || '',
          totalPorts: Number(p[3]) || 0,
        });
        break;

      case 'PORT_RESULT': {
        const port = Number(p[2]) || 0;
        const state = p[3] === 'open' ? 'open' : p[3] === 'closed' ? 'closed' : 'timeout';
        this.onEvent({
          kind: 'port-result',
          jobId: p[1],
          port,
          state,
          rttMs: Number(p[4]) || 0,
          service: WELL_KNOWN_PORTS[port] || '',
          banner: p.slice(5).join('|') || '',
        });
        break;
      }

      case 'PORT_DONE':
        this.onEvent({
          kind: 'port-done',
          jobId: p[1],
          openCount: Number(p[2]) || 0,
          totalPorts: Number(p[3]) || 0,
          elapsedMs: Number(p[4]) || 0,
        });
        break;

      case 'PORT_ERROR':
        this.onEvent({
          kind: 'port-error',
          jobId: p[1],
          message: p.slice(2).join('|') || tr(this.getLang(), 'Error en escaneo de puertos', 'Port scan error'),
        });
        break;

      case 'JOB_ERROR': {
        const jobId = p[1] || '';
        const msg = p.slice(2).join('|') || tr(this.getLang(), 'Error interno en NetProbe', 'Internal NetProbe error');
        if (jobId.startsWith('ping')) this.onEvent({ kind: 'ping-error', jobId, message: msg });
        else if (jobId.startsWith('trace')) this.onEvent({ kind: 'trace-error', jobId, message: msg });
        else if (jobId.startsWith('scan')) this.onEvent({ kind: 'scan-error', jobId, message: msg });
        else this.onEvent({ kind: 'port-error', jobId, message: msg });
        break;
      }
    }
  }
}
