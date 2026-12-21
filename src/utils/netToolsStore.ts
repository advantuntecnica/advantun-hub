import type {
  DnsLookupResult,
  IpReputationResult,
  LocalNetInterface,
  MacVendorLookupResult,
  MacVendorPrefixItem,
  NetToolTab,
  NetToolsEvent,
  WhoisResult,
} from '../../shared/types';

function ntText(es: string, en: string): string {
  return typeof document !== 'undefined' && document.documentElement.lang === 'en' ? en : es;
}

export interface PingReplyRow {
  seq: number;
  ok: boolean;
  replyIp: string;
  bytes: number;
  rttMs: number;
  ttl: number;
  statusCode: number;
  statusText: string;
  timestamp: number;
}

export interface PingState {
  running: boolean;
  jobId: string | null;
  error: string | null;
  target: string;
  count: number;
  continuous: boolean;
  intervalMs: number;
  timeoutMs: number;
  size: number;
  ttl: number;
  dontFragment: boolean;
  sourceAddress: string;
  ipVersion: 'auto' | '4' | '6';
  resolveHostname: boolean;
  resolvedIp: string;
  hostname: string;
  replies: PingReplyRow[];
  sent: number;
  received: number;
  lost: number;
  minMs: number;
  avgMs: number;
  maxMs: number;
  jitterMs: number;
  lastMs: number | null;
}

export interface TraceProbeCell {
  probeIdx: number;
  ok: boolean;
  rttMs: number;
  replyIp: string;
  statusText: string;
}

export interface TraceHopRow {
  hop: number;
  ip: string;
  hostname: string;
  probes: TraceProbeCell[];
  sent: number;
  received: number;
  lossPct: number;
  minMs: number | null;
  avgMs: number | null;
  maxMs: number | null;
  reached: boolean;
}

export interface TracertState {
  running: boolean;
  jobId: string | null;
  error: string | null;
  target: string;
  continuous: boolean;
  round: number;
  maxHops: number;
  probesPerHop: number;
  timeoutMs: number;
  size: number;
  sourceAddress: string;
  ipVersion: 'auto' | '4' | '6';
  resolveHostnames: boolean;
  resolvedIp: string;
  hostname: string;
  reached: boolean;
  hops: TraceHopRow[];
}

export interface WinMtrHopRow {
  hop: number;
  ip: string;
  hostname: string;
  sent: number;
  received: number;
  lost: number;
  lossPct: number;
  bestMs: number | null;
  avgMs: number | null;
  worstMs: number | null;
  lastMs: number | null;
  reached: boolean;
  history: Array<{ ok: boolean; rttMs: number }>;
}

export interface WinMtrState {
  running: boolean;
  phase: 'idle' | 'discovering' | 'monitoring';
  traceJobId: string | null;
  error: string | null;
  target: string;
  maxHops: number;
  intervalMs: number;
  timeoutMs: number;
  size: number;
  sourceAddress: string;
  ipVersion: 'auto' | '4' | '6';
  resolveHostnames: boolean;
  resolvedIp: string;
  hostname: string;
  hops: WinMtrHopRow[];
}

export interface IpScanHostRow {
  ip: string;
  ipNum: number;
  alive: boolean;
  rttMs: number;
  ttl: number;
  hostname: string;
  mac: string;
  vendor: string;
  openPorts: number[];
  packets: string;
}

export interface IpScanState {
  running: boolean;
  jobId: string | null;
  error: string | null;
  inputMode: 'range' | 'cidr';
  startIp: string;
  endIp: string;
  cidrInput: string;
  timeoutMs: number;
  pingCount: number;
  size: number;
  threads: number;
  sourceAddress: string;
  resolveHostnames: boolean;
  fetchMac: boolean;
  scanPortsEnabled: boolean;
  portsCsv: string;
  portTimeoutMs: number;
  scanDeadPorts: boolean;
  filterMode: 'all' | 'alive' | 'ports';
  searchQuery: string;
  sortBy: 'ip' | 'status' | 'rtt' | 'ttl' | 'hostname' | 'mac' | 'ports';
  sortDir: 'asc' | 'desc';
  scanned: number;
  total: number;
  aliveCount: number;
  elapsedMs: number;
  startedAt: number | null;
  hosts: IpScanHostRow[];
}

export interface PortResultRow {
  port: number;
  state: 'open' | 'closed' | 'timeout';
  rttMs: number;
  service: string;
  banner: string;
}

export interface PortScanState {
  running: boolean;
  jobId: string | null;
  error: string | null;
  target: string;
  portsCsv: string;
  timeoutMs: number;
  sourceAddress: string;
  grabBanner: boolean;
  resolvedIp: string;
  totalPorts: number;
  openCount: number;
  elapsedMs: number;
  results: PortResultRow[];
}

export interface DnsState {
  loading: boolean;
  target: string;
  recordType: 'ALL' | 'A' | 'AAAA' | 'CNAME' | 'MX' | 'NS' | 'TXT' | 'PTR' | 'SOA';
  dnsServer: string;
  result: DnsLookupResult | null;
}

export interface WhoisState {
  loading: boolean;
  target: string;
  result: WhoisResult | null;
}

export interface IpCheckState {
  loading: boolean;
  target: string;
  filterMode: 'all' | 'issues';
  result: IpReputationResult | null;
}

export interface MacVendorState {
  loading: boolean;
  input: string;
  result: MacVendorLookupResult | null;
  reverseQuery: string;
  reverseResults: MacVendorPrefixItem[];
}

export interface NetToolsStoreSnapshot {
  activeTab: NetToolTab;
  interfaces: LocalNetInterface[];
  ping: PingState;
  tracert: TracertState;
  winmtr: WinMtrState;
  ipscan: IpScanState;
  whois: WhoisState;
  ipcheck: IpCheckState;
  macvendor: MacVendorState;
  portscan: PortScanState;
  dns: DnsState;
  runningCount: number;
}

export function ipv4ToNum(ip: string): number {
  const parts = ip.split('.');
  if (parts.length !== 4) return 0;
  return (
    (((Number(parts[0]) || 0) << 24) |
      ((Number(parts[1]) || 0) << 16) |
      ((Number(parts[2]) || 0) << 8) |
      (Number(parts[3]) || 0)) >>>
    0
  );
}

export function numToIpv4(num: number): string {
  return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.');
}

export function parseCidrToRange(cidr: string): { startIp: string; endIp: string; count: number } | null {
  const m = /^\s*(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\s*\/\s*(\d{1,2})\s*$/.exec(cidr);
  if (!m) return null;
  const parts = m[1].split('.').map(Number);
  if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  const prefix = Number(m[2]);
  if (!Number.isInteger(prefix) || prefix < 16 || prefix > 32) return null;

  const ipNum = ipv4ToNum(m[1]);
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const net = (ipNum & mask) >>> 0;
  const bcast = (net | (~mask >>> 0)) >>> 0;

  if (prefix >= 31) {
    return { startIp: numToIpv4(net), endIp: numToIpv4(bcast), count: bcast - net + 1 };
  }
  const start = (net + 1) >>> 0;
  const end = (bcast - 1) >>> 0;
  return { startIp: numToIpv4(start), endIp: numToIpv4(end), count: end - start + 1 };
}

class NetToolsStore {
  private listeners = new Set<() => void>();
  private initialized = false;
  private unsubIpc: (() => void) | null = null;
  private scanHostBuffer: IpScanHostRow[] = [];
  private scanFlushTimer: number | null = null;
  private tracertLoopTimer: number | null = null;
  private winmtrPingJobToHop = new Map<string, number>();

  private state: NetToolsStoreSnapshot = {
    activeTab: 'ping',
    interfaces: [],
    ping: {
      running: false,
      jobId: null,
      error: null,
      target: '8.8.8.8',
      count: 10,
      continuous: true,
      intervalMs: 1000,
      timeoutMs: 2000,
      size: 32,
      ttl: 128,
      dontFragment: false,
      sourceAddress: '',
      ipVersion: 'auto',
      resolveHostname: true,
      resolvedIp: '',
      hostname: '',
      replies: [],
      sent: 0,
      received: 0,
      lost: 0,
      minMs: 0,
      avgMs: 0,
      maxMs: 0,
      jitterMs: 0,
      lastMs: null,
    },
    tracert: {
      running: false,
      jobId: null,
      error: null,
      target: '1.1.1.1',
      continuous: false,
      round: 0,
      maxHops: 30,
      probesPerHop: 3,
      timeoutMs: 1500,
      size: 32,
      sourceAddress: '',
      ipVersion: 'auto',
      resolveHostnames: true,
      resolvedIp: '',
      hostname: '',
      reached: false,
      hops: [],
    },
    winmtr: {
      running: false,
      phase: 'idle',
      traceJobId: null,
      error: null,
      target: '8.8.8.8',
      maxHops: 30,
      intervalMs: 1000,
      timeoutMs: 1500,
      size: 32,
      sourceAddress: '',
      ipVersion: 'auto',
      resolveHostnames: true,
      resolvedIp: '',
      hostname: '',
      hops: [],
    },
    ipscan: {
      running: false,
      jobId: null,
      error: null,
      inputMode: 'range',
      startIp: '192.168.1.1',
      endIp: '192.168.1.254',
      cidrInput: '192.168.1.0/24',
      timeoutMs: 600,
      pingCount: 1,
      size: 32,
      threads: 80,
      sourceAddress: '',
      resolveHostnames: true,
      fetchMac: true,
      scanPortsEnabled: true,
      portsCsv: '22,23,80,443,8291,8080,8728',
      portTimeoutMs: 350,
      scanDeadPorts: false,
      filterMode: 'alive',
      searchQuery: '',
      sortBy: 'ip',
      sortDir: 'asc',
      scanned: 0,
      total: 0,
      aliveCount: 0,
      elapsedMs: 0,
      startedAt: null,
      hosts: [],
    },
    whois: {
      loading: false,
      target: '1.1.1.1',
      result: null,
    },
    ipcheck: {
      loading: false,
      target: '',
      filterMode: 'all',
      result: null,
    },
    macvendor: {
      loading: false,
      input: '',
      result: null,
      reverseQuery: '',
      reverseResults: [],
    },
    portscan: {
      running: false,
      jobId: null,
      error: null,
      target: '192.168.1.1',
      portsCsv: '21,22,23,53,80,443,161,179,1812,2000,3389,8080,8291,8443,8728,8729',
      timeoutMs: 1200,
      sourceAddress: '',
      grabBanner: true,
      resolvedIp: '',
      totalPorts: 0,
      openCount: 0,
      elapsedMs: 0,
      results: [],
    },
    dns: {
      loading: false,
      target: 'google.com',
      recordType: 'ALL',
      dnsServer: '',
      result: null,
    },
    runningCount: 0,
  };

  public ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;
    this.unsubIpc = window.hubAPI.onNetEvent((ev) => this.handleEvent(ev));
    this.refreshInterfaces(true);
  }

  public dispose(): void {
    if (this.unsubIpc) {
      this.unsubIpc();
      this.unsubIpc = null;
    }
    this.initialized = false;
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getSnapshot = (): NetToolsStoreSnapshot => this.state;

  public getRunningCount = (): number => this.state.runningCount;

  private emit(next: NetToolsStoreSnapshot): void {
    const runningCount =
      (next.ping.running ? 1 : 0) +
      (next.tracert.running ? 1 : 0) +
      (next.winmtr.running ? 1 : 0) +
      (next.ipscan.running ? 1 : 0) +
      (next.portscan.running ? 1 : 0) +
      (next.whois.loading ? 1 : 0) +
      (next.ipcheck.loading ? 1 : 0) +
      (next.macvendor.loading ? 1 : 0);
    this.state = { ...next, runningCount };
    for (const l of this.listeners) l();
  }

  public async refreshInterfaces(seedDefaultSubnet = false): Promise<void> {
    try {
      const list = await window.hubAPI.netGetInterfaces();
      let ipscan = this.state.ipscan;
      let portscan = this.state.portscan;

      if (seedDefaultSubnet) {
        const primary = list.find((i) => !i.internal && i.family === 'IPv4' && i.rangeStart && i.rangeEnd);
        if (primary && primary.rangeStart && primary.rangeEnd) {
          const octets = primary.rangeStart.split('.');
          const cidr24 = octets.length === 4 ? `${octets[0]}.${octets[1]}.${octets[2]}.0/24` : primary.cidr || '';
          ipscan = {
            ...ipscan,
            startIp: primary.rangeStart,
            endIp: primary.rangeEnd,
            cidrInput: cidr24,
          };
          portscan = {
            ...portscan,
            target: primary.rangeStart,
          };
        }
      }

      this.emit({ ...this.state, interfaces: list, ipscan, portscan });
    } catch {
      // ignore
    }
  }

  public setActiveTab(tab: NetToolTab): void {
    if (this.state.activeTab === tab) return;
    this.emit({ ...this.state, activeTab: tab });
  }

  public updatePing(patch: Partial<PingState>): void {
    this.emit({ ...this.state, ping: { ...this.state.ping, ...patch } });
  }

  public updateTracert(patch: Partial<TracertState>): void {
    this.emit({ ...this.state, tracert: { ...this.state.tracert, ...patch } });
  }

  public updateWinMtr(patch: Partial<WinMtrState>): void {
    this.emit({ ...this.state, winmtr: { ...this.state.winmtr, ...patch } });
  }

  public clearWinMtr(): void {
    this.emit({
      ...this.state,
      winmtr: {
        ...this.state.winmtr,
        error: null,
        resolvedIp: '',
        hostname: '',
        hops: [],
        phase: this.state.winmtr.running ? this.state.winmtr.phase : 'idle',
      },
    });
  }

  public resetWinMtrStats(): void {
    this.updateWinMtr({
      hops: this.state.winmtr.hops.map((h) => ({
        ...h,
        sent: 0,
        received: 0,
        lost: 0,
        lossPct: 0,
        bestMs: null,
        avgMs: null,
        worstMs: null,
        lastMs: null,
        history: [],
      })),
    });
  }

  public updateIpScan(patch: Partial<IpScanState>): void {
    this.emit({ ...this.state, ipscan: { ...this.state.ipscan, ...patch } });
  }

  public updatePortScan(patch: Partial<PortScanState>): void {
    this.emit({ ...this.state, portscan: { ...this.state.portscan, ...patch } });
  }

  public updateDns(patch: Partial<DnsState>): void {
    this.emit({ ...this.state, dns: { ...this.state.dns, ...patch } });
  }

  public updateWhois(patch: Partial<WhoisState>): void {
    this.emit({ ...this.state, whois: { ...this.state.whois, ...patch } });
  }

  public updateIpCheck(patch: Partial<IpCheckState>): void {
    this.emit({ ...this.state, ipcheck: { ...this.state.ipcheck, ...patch } });
  }

  public updateMacVendor(patch: Partial<MacVendorState>): void {
    this.emit({ ...this.state, macvendor: { ...this.state.macvendor, ...patch } });
  }

  public clearPing(): void {
    this.emit({
      ...this.state,
      ping: {
        ...this.state.ping,
        error: null,
        resolvedIp: '',
        hostname: '',
        replies: [],
        sent: 0,
        received: 0,
        lost: 0,
        minMs: 0,
        avgMs: 0,
        maxMs: 0,
        jitterMs: 0,
        lastMs: null,
      },
    });
  }

  public clearTracert(): void {
    this.emit({
      ...this.state,
      tracert: {
        ...this.state.tracert,
        error: null,
        resolvedIp: '',
        hostname: '',
        reached: false,
        round: 0,
        hops: [],
      },
    });
  }

  public clearIpScan(): void {
    this.scanHostBuffer = [];
    if (this.scanFlushTimer) {
      window.clearTimeout(this.scanFlushTimer);
      this.scanFlushTimer = null;
    }
    this.emit({
      ...this.state,
      ipscan: {
        ...this.state.ipscan,
        error: null,
        scanned: 0,
        total: 0,
        aliveCount: 0,
        elapsedMs: 0,
        startedAt: null,
        hosts: [],
      },
    });
  }

  public async startPing(overrideTarget?: string): Promise<void> {
    this.ensureInitialized();
    const prev = this.state.ping;
    if (prev.running && prev.jobId) {
      await window.hubAPI.netStopJob(prev.jobId);
    }

    const target = (overrideTarget !== undefined ? overrideTarget : prev.target).trim();
    if (!target) {
      this.updatePing({ error: ntText('Ingresa una IP o dominio de destino.', 'Enter a target IP or domain.') });
      return;
    }

    const jobId = `ping-${Date.now()}`;
    this.emit({
      ...this.state,
      ping: {
        ...prev,
        target,
        running: true,
        jobId,
        error: null,
        resolvedIp: '',
        hostname: '',
        replies: [],
        sent: 0,
        received: 0,
        lost: 0,
        minMs: 0,
        avgMs: 0,
        maxMs: 0,
        jitterMs: 0,
        lastMs: null,
      },
    });

    const res = await window.hubAPI.netStartPing({
      jobId,
      target,
      count: prev.continuous ? 0 : Math.max(1, prev.count || 4),
      intervalMs: Math.max(50, prev.intervalMs || 1000),
      timeoutMs: Math.max(100, prev.timeoutMs || 2000),
      size: Math.max(0, Math.min(65500, prev.size ?? 32)),
      ttl: Math.max(1, Math.min(255, prev.ttl || 128)),
      dontFragment: prev.dontFragment,
      sourceAddress: prev.sourceAddress.trim() || undefined,
      ipVersion: prev.ipVersion,
      resolveHostname: prev.resolveHostname,
    });

    if (!res.ok) {
      this.updatePing({ running: false, jobId: null, error: res.error || ntText('No se pudo iniciar Ping.', 'Could not start Ping.') });
    }
  }

  public async stopPing(): Promise<void> {
    const { jobId } = this.state.ping;
    if (jobId) await window.hubAPI.netStopJob(jobId);
    this.updatePing({ running: false });
  }

  public async startTracert(overrideTarget?: string, isLoopContinuation = false): Promise<void> {
    this.ensureInitialized();
    if (this.tracertLoopTimer) {
      window.clearTimeout(this.tracertLoopTimer);
      this.tracertLoopTimer = null;
    }
    const prev = this.state.tracert;
    if (!isLoopContinuation && prev.running && prev.jobId) {
      await window.hubAPI.netStopJob(prev.jobId);
    }

    const target = (overrideTarget !== undefined ? overrideTarget : prev.target).trim();
    if (!target) {
      this.updateTracert({ error: ntText('Ingresa una IP o dominio de destino.', 'Enter a target IP or domain.') });
      return;
    }

    const jobId = `trace-${Date.now()}`;
    const nextRound = isLoopContinuation ? prev.round + 1 : 1;
    this.emit({
      ...this.state,
      tracert: {
        ...prev,
        target,
        running: true,
        jobId,
        error: null,
        round: nextRound,
        resolvedIp: isLoopContinuation ? prev.resolvedIp : '',
        hostname: isLoopContinuation ? prev.hostname : '',
        reached: false,
        hops: isLoopContinuation ? prev.hops.map((h) => ({ ...h, probes: [] })) : [],
      },
    });

    const res = await window.hubAPI.netStartTracert({
      jobId,
      target,
      maxHops: Math.max(1, Math.min(64, prev.maxHops || 30)),
      probesPerHop: Math.max(1, Math.min(6, prev.probesPerHop || 3)),
      timeoutMs: Math.max(150, prev.timeoutMs || 1500),
      size: Math.max(0, Math.min(1472, prev.size ?? 32)),
      sourceAddress: prev.sourceAddress.trim() || undefined,
      ipVersion: prev.ipVersion,
      resolveHostnames: prev.resolveHostnames,
    });

    if (!res.ok) {
      this.updateTracert({ running: false, jobId: null, error: res.error || ntText('No se pudo iniciar Tracert.', 'Could not start Tracert.') });
    }
  }

  public async stopTracert(): Promise<void> {
    if (this.tracertLoopTimer) {
      window.clearTimeout(this.tracertLoopTimer);
      this.tracertLoopTimer = null;
    }
    const { jobId } = this.state.tracert;
    if (jobId) await window.hubAPI.netStopJob(jobId);
    this.updateTracert({ running: false, jobId: null });
  }

  public async startWinMtr(overrideTarget?: string): Promise<void> {
    this.ensureInitialized();
    await this.stopWinMtr();

    const prev = this.state.winmtr;
    const target = (overrideTarget !== undefined ? overrideTarget : prev.target).trim();
    if (!target) {
      this.updateWinMtr({ error: ntText('Ingresa una IP o dominio de destino.', 'Enter a target IP or domain.') });
      return;
    }

    const traceJobId = `mtr-trace-${Date.now()}`;
    this.emit({
      ...this.state,
      winmtr: {
        ...prev,
        target,
        running: true,
        phase: 'discovering',
        traceJobId,
        error: null,
        resolvedIp: '',
        hostname: '',
        hops: [],
      },
    });

    const res = await window.hubAPI.netStartTracert({
      jobId: traceJobId,
      target,
      maxHops: Math.max(1, Math.min(64, prev.maxHops || 30)),
      probesPerHop: 1,
      timeoutMs: Math.max(200, prev.timeoutMs || 1500),
      size: Math.max(0, Math.min(1472, prev.size ?? 32)),
      sourceAddress: prev.sourceAddress.trim() || undefined,
      ipVersion: prev.ipVersion,
      resolveHostnames: prev.resolveHostnames,
    });

    if (!res.ok) {
      this.updateWinMtr({
        running: false,
        phase: 'idle',
        traceJobId: null,
        error: res.error || ntText('No se pudo iniciar WinMTR.', 'Could not start WinMTR.'),
      });
    }
  }

  private async launchWinMtrHopPings(): Promise<void> {
    const mtr = this.state.winmtr;
    if (!mtr.running) return;

    this.winmtrPingJobToHop.clear();
    const hopsWithIp = mtr.hops.filter((h) => Boolean(h.ip && h.ip.trim()));
    if (hopsWithIp.length === 0) {
      this.updateWinMtr({
        running: false,
        phase: 'idle',
        error: ntText('No se descubrió ningún salto con respuesta IP.', 'No responding hops were discovered.'),
      });
      return;
    }

    this.updateWinMtr({ phase: 'monitoring' });
    const stamp = Date.now();
    for (const h of hopsWithIp) {
      if (!this.state.winmtr.running) break;
      const pingJobId = `mtr-ping-${stamp}-${h.hop}`;
      this.winmtrPingJobToHop.set(pingJobId, h.hop);
      await window.hubAPI.netStartPing({
        jobId: pingJobId,
        target: h.ip,
        count: 0,
        intervalMs: Math.max(200, mtr.intervalMs || 1000),
        timeoutMs: Math.max(200, mtr.timeoutMs || 1500),
        size: Math.max(0, Math.min(1472, mtr.size ?? 32)),
        ttl: 128,
        dontFragment: false,
        sourceAddress: mtr.sourceAddress.trim() || undefined,
        ipVersion: mtr.ipVersion,
        resolveHostname: false,
      });
    }
  }

  public async stopWinMtr(): Promise<void> {
    const { traceJobId } = this.state.winmtr;
    const pingIds = Array.from(this.winmtrPingJobToHop.keys());
    this.winmtrPingJobToHop.clear();
    if (traceJobId) {
      await window.hubAPI.netStopJob(traceJobId);
    }
    await Promise.all(pingIds.map((id) => window.hubAPI.netStopJob(id)));
    if (this.state.winmtr.running || this.state.winmtr.phase !== 'idle') {
      this.updateWinMtr({ running: false, phase: 'idle', traceJobId: null });
    }
  }

  public async startIpScan(): Promise<void> {
    this.ensureInitialized();
    const prev = this.state.ipscan;
    if (prev.running && prev.jobId) {
      await window.hubAPI.netStopJob(prev.jobId);
    }

    let startIp = prev.startIp.trim();
    let endIp = prev.endIp.trim();
    if (prev.inputMode === 'cidr') {
      const parsed = parseCidrToRange(prev.cidrInput);
      if (!parsed) {
        this.updateIpScan({
          error: ntText(
            'Formato CIDR inválido. Usa por ejemplo 192.168.1.0/24 (máscaras /16 a /32).',
            'Invalid CIDR format. Use e.g. 192.168.1.0/24 (masks /16 to /32).',
          ),
        });
        return;
      }
      startIp = parsed.startIp;
      endIp = parsed.endIp;
    }

    this.scanHostBuffer = [];
    if (this.scanFlushTimer) {
      window.clearTimeout(this.scanFlushTimer);
      this.scanFlushTimer = null;
    }

    const jobId = `scan-${Date.now()}`;
    this.emit({
      ...this.state,
      ipscan: {
        ...prev,
        startIp,
        endIp,
        running: true,
        jobId,
        error: null,
        scanned: 0,
        total: 0,
        aliveCount: 0,
        elapsedMs: 0,
        startedAt: Date.now(),
        hosts: [],
      },
    });

    const res = await window.hubAPI.netStartIpScan({
      jobId,
      startIp,
      endIp,
      timeoutMs: Math.max(100, prev.timeoutMs || 600),
      pingCount: Math.max(1, Math.min(10, prev.pingCount || 1)),
      size: Math.max(0, Math.min(1472, prev.size ?? 32)),
      threads: Math.max(1, Math.min(200, prev.threads || 80)),
      sourceAddress: prev.sourceAddress.trim() || undefined,
      resolveHostnames: prev.resolveHostnames,
      fetchMac: prev.fetchMac,
      portsCsv: prev.scanPortsEnabled ? prev.portsCsv : '',
      portTimeoutMs: Math.max(80, prev.portTimeoutMs || 350),
      scanDeadPorts: prev.scanPortsEnabled && prev.scanDeadPorts,
      aliveOnlyEmit: false,
    });

    if (!res.ok) {
      this.updateIpScan({ running: false, jobId: null, error: res.error || ntText('No se pudo iniciar el escaneo.', 'Could not start scan.') });
    }
  }

  public async stopIpScan(): Promise<void> {
    const { jobId } = this.state.ipscan;
    if (jobId) await window.hubAPI.netStopJob(jobId);
    this.flushScanBuffer();
    this.updateIpScan({ running: false });
  }

  public async startPortScan(overrideTarget?: string): Promise<void> {
    this.ensureInitialized();
    const prev = this.state.portscan;
    if (prev.running && prev.jobId) {
      await window.hubAPI.netStopJob(prev.jobId);
    }

    const target = (overrideTarget !== undefined ? overrideTarget : prev.target).trim();
    if (!target) {
      this.updatePortScan({ error: ntText('Ingresa una IP o dominio para probar puertos.', 'Enter an IP or domain to test ports.') });
      return;
    }

    const jobId = `port-${Date.now()}`;
    this.emit({
      ...this.state,
      portscan: {
        ...prev,
        target,
        running: true,
        jobId,
        error: null,
        resolvedIp: '',
        totalPorts: 0,
        openCount: 0,
        elapsedMs: 0,
        results: [],
      },
    });

    const res = await window.hubAPI.netStartPortScan({
      jobId,
      target,
      portsCsv: prev.portsCsv,
      timeoutMs: Math.max(100, prev.timeoutMs || 1200),
      sourceAddress: prev.sourceAddress.trim() || undefined,
      grabBanner: prev.grabBanner,
    });

    if (!res.ok) {
      this.updatePortScan({
        running: false,
        jobId: null,
        error: res.error || ntText('No se pudo iniciar el test de puertos.', 'Could not start port test.'),
      });
    }
  }

  public async stopPortScan(): Promise<void> {
    const { jobId } = this.state.portscan;
    if (jobId) await window.hubAPI.netStopJob(jobId);
    this.updatePortScan({ running: false });
  }

  public async runDns(overrideTarget?: string): Promise<void> {
    const prev = this.state.dns;
    const target = (overrideTarget !== undefined ? overrideTarget : prev.target).trim();
    if (!target) return;
    this.updateDns({ target, loading: true });
    const result = await window.hubAPI.netDnsLookup({
      target,
      recordType: prev.recordType,
      dnsServer: prev.dnsServer.trim() || undefined,
    });
    this.updateDns({ loading: false, result });
  }

  public async runWhois(overrideTarget?: string): Promise<void> {
    const prev = this.state.whois;
    const target = (overrideTarget !== undefined ? overrideTarget : prev.target).trim();
    if (!target) return;
    this.updateWhois({ target, loading: true });
    try {
      const result = await window.hubAPI.netWhoisLookup(target);
      this.updateWhois({ loading: false, result });
    } catch (err) {
      this.updateWhois({
        loading: false,
        result: {
          ok: false,
          query: target,
          rawText: '',
          elapsedMs: 0,
          error: err instanceof Error ? err.message : ntText('Error consultando WHOIS.', 'Error querying WHOIS.'),
        },
      });
    }
  }

  public async fillMyPublicIpFor(which: 'whois' | 'ipcheck'): Promise<void> {
    const res = await window.hubAPI.netGetPublicIp();
    if (!res.ok || !res.ip) return;
    if (which === 'whois') {
      await this.runWhois(res.ip);
    } else {
      await this.runIpCheck(res.ip);
    }
  }

  public async runIpCheck(overrideTarget?: string): Promise<void> {
    const prev = this.state.ipcheck;
    const target = (overrideTarget !== undefined ? overrideTarget : prev.target).trim();
    if (!target) return;
    this.updateIpCheck({ target, loading: true });
    try {
      const result = await window.hubAPI.netIpReputation(target);
      this.updateIpCheck({ loading: false, result });
    } catch (err) {
      this.updateIpCheck({
        loading: false,
        result: {
          ok: false,
          query: target,
          ip: '',
          verdict: 'clean',
          riskScore: 0,
          listedCount: 0,
          policyListedCount: 0,
          checkedCount: 0,
          flags: { proxy: false, hosting: false, mobile: false, tor: false, stopForumSpam: false },
          blacklists: [],
          elapsedMs: 0,
          error: err instanceof Error ? err.message : ntText('Error verificando reputación IP.', 'Error checking IP reputation.'),
        },
      });
    }
  }

  public async runMacLookup(overrideInput?: string): Promise<void> {
    const prev = this.state.macvendor;
    const input = (overrideInput !== undefined ? overrideInput : prev.input).trim();
    if (!input) return;
    this.updateMacVendor({ input, loading: true });
    try {
      const result = await window.hubAPI.netMacLookup(input);
      this.updateMacVendor({ loading: false, result });
    } catch (err) {
      this.updateMacVendor({
        loading: false,
        result: {
          ok: false,
          rows: [],
          elapsedMs: 0,
          error: err instanceof Error ? err.message : ntText('Error consultando MAC Vendor.', 'Error looking up MAC Vendor.'),
        },
      });
    }
  }

  public async runMacReverseSearch(query: string): Promise<void> {
    this.updateMacVendor({ reverseQuery: query });
    if (!query.trim()) {
      this.updateMacVendor({ reverseResults: [] });
      return;
    }
    const items = await window.hubAPI.netMacSearchVendor(query.trim());
    this.updateMacVendor({ reverseResults: items });
  }

  public prefillTarget(raw: string): void {
    const clean = raw.trim().replace(/^https?:\/\//i, '').split('/')[0];
    if (!clean) return;

    // Check if MAC address
    if (/^([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}$/.test(clean) || /^([0-9a-fA-F]{4}\.){2}[0-9a-fA-F]{4}$/.test(clean)) {
      this.emit({
        ...this.state,
        activeTab: 'macvendor',
        macvendor: { ...this.state.macvendor, input: clean },
      });
      return;
    }

    // Check if CIDR subnet
    const cidrRange = parseCidrToRange(clean);
    if (cidrRange) {
      this.emit({
        ...this.state,
        activeTab: 'ipscan',
        ipscan: {
          ...this.state.ipscan,
          inputMode: 'cidr',
          cidrInput: clean,
          startIp: cidrRange.startIp,
          endIp: cidrRange.endIp,
        },
      });
      return;
    }

    // Strip optional :port for Ping/Tracert/Whois/Blacklist
    const hostOnly = clean.includes(':') && !clean.includes('::') ? clean.split(':')[0] : clean;
    this.emit({
      ...this.state,
      ping: this.state.ping.running ? this.state.ping : { ...this.state.ping, target: hostOnly },
      tracert: this.state.tracert.running ? this.state.tracert : { ...this.state.tracert, target: hostOnly },
      winmtr: this.state.winmtr.running ? this.state.winmtr : { ...this.state.winmtr, target: hostOnly },
      whois: this.state.whois.loading ? this.state.whois : { ...this.state.whois, target: hostOnly },
      ipcheck: this.state.ipcheck.loading ? this.state.ipcheck : { ...this.state.ipcheck, target: hostOnly },
      portscan: this.state.portscan.running ? this.state.portscan : { ...this.state.portscan, target: hostOnly },
      dns: { ...this.state.dns, target: hostOnly },
    });
  }

  public jumpAndRun(tab: NetToolTab, rawTarget: string): void {
    const trimmed = rawTarget.trim();
    this.setActiveTab(tab);
    if (!trimmed) return;
    if (tab === 'macvendor') {
      void this.runMacLookup(trimmed);
      return;
    }
    const hostOnly = trimmed.replace(/^https?:\/\//i, '').split('/')[0].split(':')[0];
    if (!hostOnly) return;
    if (tab === 'ping') {
      void this.startPing(hostOnly);
    } else if (tab === 'tracert') {
      void this.startTracert(hostOnly);
    } else if (tab === 'winmtr') {
      void this.startWinMtr(hostOnly);
    } else if (tab === 'whois') {
      void this.runWhois(hostOnly);
    } else if (tab === 'ipcheck') {
      void this.runIpCheck(hostOnly);
    } else if (tab === 'dns-ports') {
      void this.startPortScan(hostOnly);
    }
  }

  private flushScanBuffer(): void {
    if (this.scanFlushTimer) {
      window.clearTimeout(this.scanFlushTimer);
      this.scanFlushTimer = null;
    }
    if (this.scanHostBuffer.length === 0) return;
    const batch = this.scanHostBuffer.splice(0, this.scanHostBuffer.length);
    const merged = [...this.state.ipscan.hosts, ...batch];
    const aliveCount = merged.reduce((acc, h) => acc + (h.alive ? 1 : 0), 0);
    this.emit({
      ...this.state,
      ipscan: {
        ...this.state.ipscan,
        hosts: merged,
        aliveCount: Math.max(this.state.ipscan.aliveCount, aliveCount),
      },
    });
  }

  private handleEvent(ev: NetToolsEvent): void {
    // 1. PING EVENTS
    if (ev.kind === 'ping-start' && ev.jobId === this.state.ping.jobId) {
      this.updatePing({ resolvedIp: ev.resolvedIp, hostname: ev.hostname });
      return;
    }
    if (ev.kind === 'ping-reply' && ev.jobId === this.state.ping.jobId) {
      const p = this.state.ping;
      const nextReplies = [...p.replies, ev].slice(-2000);
      const sent = p.sent + 1;
      const received = p.received + (ev.ok ? 1 : 0);
      const lost = sent - received;
      let minMs = p.minMs;
      let maxMs = p.maxMs;
      let avgMs = p.avgMs;
      let jitterMs = p.jitterMs;

      if (ev.ok) {
        minMs = received === 1 ? ev.rttMs : Math.min(p.minMs, ev.rttMs);
        maxMs = received === 1 ? ev.rttMs : Math.max(p.maxMs, ev.rttMs);
        avgMs = received === 1 ? ev.rttMs : Math.round(((p.avgMs * (received - 1) + ev.rttMs) / received) * 10) / 10;
        if (p.lastMs !== null) {
          const delta = Math.abs(ev.rttMs - p.lastMs);
          jitterMs =
            received <= 2
              ? Math.round(delta * 10) / 10
              : Math.round(((p.jitterMs * (received - 2) + delta) / (received - 1)) * 10) / 10;
        }
      }

      this.updatePing({
        replies: nextReplies,
        sent,
        received,
        lost,
        minMs,
        avgMs,
        maxMs,
        jitterMs,
        lastMs: ev.ok ? ev.rttMs : p.lastMs,
      });
      return;
    }
    if (ev.kind === 'ping-done' && ev.jobId === this.state.ping.jobId) {
      this.updatePing({
        running: false,
        sent: ev.sent,
        received: ev.received,
        lost: ev.lost,
        minMs: ev.minMs,
        avgMs: ev.avgMs,
        maxMs: ev.maxMs,
        jitterMs: ev.jitterMs,
      });
      return;
    }
    if (ev.kind === 'ping-error' && ev.jobId === this.state.ping.jobId) {
      this.updatePing({ running: false, error: ev.message });
      return;
    }

    // 2. TRACERT EVENTS
    if (ev.kind === 'trace-start' && ev.jobId === this.state.tracert.jobId) {
      this.updateTracert({ resolvedIp: ev.resolvedIp, hostname: ev.hostname });
      return;
    }
    if (ev.kind === 'trace-probe' && ev.jobId === this.state.tracert.jobId) {
      const hops = [...this.state.tracert.hops];
      let idx = hops.findIndex((h) => h.hop === ev.hop);
      if (idx === -1) {
        hops.push({
          hop: ev.hop,
          ip: ev.replyIp || '',
          hostname: '',
          probes: [],
          sent: 0,
          received: 0,
          lossPct: 0,
          minMs: null,
          avgMs: null,
          maxMs: null,
          reached: ev.reached,
        });
        idx = hops.length - 1;
      }

      const row = { ...hops[idx], probes: [...hops[idx].probes] };
      row.probes.push({
        probeIdx: ev.probeIdx,
        ok: ev.ok,
        rttMs: ev.rttMs,
        replyIp: ev.replyIp,
        statusText: ev.statusText,
      });
      if (!row.ip && ev.replyIp) row.ip = ev.replyIp;
      if (ev.reached) row.reached = true;
      row.sent = row.probes.length;
      const okProbes = row.probes.filter((pr) => pr.ok);
      row.received = okProbes.length;
      row.lossPct = row.sent > 0 ? Math.round(((row.sent - row.received) / row.sent) * 100) : 0;
      if (okProbes.length > 0) {
        const rtts = okProbes.map((pr) => pr.rttMs);
        row.minMs = Math.min(...rtts);
        row.maxMs = Math.max(...rtts);
        row.avgMs = Math.round((rtts.reduce((a, b) => a + b, 0) / rtts.length) * 10) / 10;
      }

      hops[idx] = row;
      this.updateTracert({ hops });
      return;
    }
    if (ev.kind === 'trace-host' && ev.jobId === this.state.tracert.jobId) {
      const hops = this.state.tracert.hops.map((h) =>
        h.hop === ev.hop && (!h.ip || h.ip === ev.replyIp) ? { ...h, hostname: ev.hostname } : h,
      );
      this.updateTracert({ hops });
      return;
    }
    if (ev.kind === 'trace-done' && ev.jobId === this.state.tracert.jobId) {
      if (this.state.tracert.continuous && this.state.tracert.running) {
        this.updateTracert({ reached: ev.reached });
        this.tracertLoopTimer = window.setTimeout(() => {
          this.tracertLoopTimer = null;
          if (this.state.tracert.running && this.state.tracert.continuous) {
            void this.startTracert(undefined, true);
          }
        }, 1200);
      } else {
        this.updateTracert({ running: false, reached: ev.reached });
      }
      return;
    }
    if (ev.kind === 'trace-error' && ev.jobId === this.state.tracert.jobId) {
      this.updateTracert({ running: false, error: ev.message });
      return;
    }

    // 2B. WINMTR EVENTS (discovery tracert + continuous per-hop ping)
    if (ev.kind === 'trace-start' && ev.jobId === this.state.winmtr.traceJobId) {
      this.updateWinMtr({ resolvedIp: ev.resolvedIp, hostname: ev.hostname });
      return;
    }
    if (ev.kind === 'trace-probe' && ev.jobId === this.state.winmtr.traceJobId) {
      const hops = [...this.state.winmtr.hops];
      let idx = hops.findIndex((h) => h.hop === ev.hop);
      if (idx === -1) {
        const ok = ev.ok;
        hops.push({
          hop: ev.hop,
          ip: ev.replyIp || '',
          hostname: '',
          sent: 1,
          received: ok ? 1 : 0,
          lost: ok ? 0 : 1,
          lossPct: ok ? 0 : 100,
          bestMs: ok ? ev.rttMs : null,
          avgMs: ok ? ev.rttMs : null,
          worstMs: ok ? ev.rttMs : null,
          lastMs: ok ? ev.rttMs : null,
          reached: ev.reached,
          history: [{ ok, rttMs: ok ? ev.rttMs : 0 }],
        });
      } else {
        const cur = hops[idx];
        const ip = cur.ip || ev.replyIp || '';
        hops[idx] = { ...cur, ip, reached: cur.reached || ev.reached };
      }
      hops.sort((a, b) => a.hop - b.hop);
      this.updateWinMtr({ hops });
      return;
    }
    if (ev.kind === 'trace-host' && ev.jobId === this.state.winmtr.traceJobId) {
      const hops = this.state.winmtr.hops.map((h) =>
        h.hop === ev.hop && (!h.ip || h.ip === ev.replyIp) ? { ...h, hostname: ev.hostname } : h,
      );
      this.updateWinMtr({ hops });
      return;
    }
    if (ev.kind === 'trace-done' && ev.jobId === this.state.winmtr.traceJobId) {
      void this.launchWinMtrHopPings();
      return;
    }
    if (ev.kind === 'trace-error' && ev.jobId === this.state.winmtr.traceJobId) {
      this.updateWinMtr({ running: false, phase: 'idle', error: ev.message });
      return;
    }
    if (ev.kind === 'ping-reply' && this.winmtrPingJobToHop.has(ev.jobId)) {
      const hopNum = this.winmtrPingJobToHop.get(ev.jobId)!;
      const hops = this.state.winmtr.hops.map((h) => {
        if (h.hop !== hopNum) return h;
        const sent = h.sent + 1;
        const received = h.received + (ev.ok ? 1 : 0);
        const lost = sent - received;
        const lossPct = Math.round((lost / sent) * 1000) / 10;
        let bestMs = h.bestMs;
        let worstMs = h.worstMs;
        let avgMs = h.avgMs;
        let lastMs = h.lastMs;
        if (ev.ok) {
          lastMs = ev.rttMs;
          bestMs = bestMs === null ? ev.rttMs : Math.min(bestMs, ev.rttMs);
          worstMs = worstMs === null ? ev.rttMs : Math.max(worstMs, ev.rttMs);
          avgMs =
            avgMs === null || received === 1
              ? ev.rttMs
              : Math.round(((avgMs * (received - 1) + ev.rttMs) / received) * 10) / 10;
        }
        const nextHistory = [...(h.history || []), { ok: ev.ok, rttMs: ev.ok ? ev.rttMs : 0 }].slice(-36);
        return { ...h, sent, received, lost, lossPct, bestMs, avgMs, worstMs, lastMs, history: nextHistory };
      });
      this.updateWinMtr({ hops });
      return;
    }

    // 3. IP SCAN EVENTS (batched flush for 60fps smoothness on /24 and /22 scans!)
    if (ev.kind === 'scan-start' && ev.jobId === this.state.ipscan.jobId) {
      this.updateIpScan({ total: ev.totalHosts, startIp: ev.startIp, endIp: ev.endIp });
      return;
    }
    if (ev.kind === 'scan-host' && ev.jobId === this.state.ipscan.jobId) {
      this.scanHostBuffer.push({
        ip: ev.ip,
        ipNum: ipv4ToNum(ev.ip),
        alive: ev.alive,
        rttMs: ev.rttMs,
        ttl: ev.ttl,
        hostname: ev.hostname,
        mac: ev.mac,
        vendor: ev.vendor,
        openPorts: ev.openPorts,
        packets: ev.packets,
      });
      if (!this.scanFlushTimer) {
        this.scanFlushTimer = window.setTimeout(() => this.flushScanBuffer(), 75);
      }
      return;
    }
    if (ev.kind === 'scan-progress' && ev.jobId === this.state.ipscan.jobId) {
      this.flushScanBuffer();
      const elapsedMs = this.state.ipscan.startedAt ? Date.now() - this.state.ipscan.startedAt : 0;
      this.updateIpScan({
        scanned: ev.scanned,
        total: ev.total,
        aliveCount: ev.aliveCount,
        elapsedMs,
      });
      return;
    }
    if (ev.kind === 'scan-done' && ev.jobId === this.state.ipscan.jobId) {
      this.flushScanBuffer();
      this.updateIpScan({
        running: false,
        scanned: ev.scanned,
        total: ev.total,
        aliveCount: ev.aliveCount,
        elapsedMs: ev.elapsedMs,
      });
      return;
    }
    if (ev.kind === 'scan-error' && ev.jobId === this.state.ipscan.jobId) {
      this.flushScanBuffer();
      this.updateIpScan({ running: false, error: ev.message });
      return;
    }

    // 4. PORT SCAN EVENTS
    if (ev.kind === 'port-start' && ev.jobId === this.state.portscan.jobId) {
      this.updatePortScan({ resolvedIp: ev.resolvedIp, totalPorts: ev.totalPorts });
      return;
    }
    if (ev.kind === 'port-result' && ev.jobId === this.state.portscan.jobId) {
      const next = [...this.state.portscan.results, ev].sort((a, b) => a.port - b.port);
      const openCount = next.filter((r) => r.state === 'open').length;
      this.updatePortScan({ results: next, openCount });
      return;
    }
    if (ev.kind === 'port-done' && ev.jobId === this.state.portscan.jobId) {
      this.updatePortScan({
        running: false,
        openCount: ev.openCount,
        totalPorts: ev.totalPorts,
        elapsedMs: ev.elapsedMs,
      });
      return;
    }
    if (ev.kind === 'port-error' && ev.jobId === this.state.portscan.jobId) {
      this.updatePortScan({ running: false, error: ev.message });
      return;
    }
  }
}

export const netToolsStore = new NetToolsStore();
