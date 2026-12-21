import { session } from 'electron';
import type {
  AppConfig,
  NetMonDeviceConfig,
  NetMonDeviceSnapshot,
  NetMonMetricCategory,
  NetMonMonitorState,
  NetMonSensorReading,
  NetMonThresholds,
} from '../shared/types';

interface HardwareThresholdProfile {
  label: string;
  pattern: RegExp;
  thresholds: Required<NetMonThresholds>;
}

const DEFAULT_THRESHOLDS: Required<NetMonThresholds> = {
  tempWarn: 65,
  tempCrit: 75,
  cpuWarn: 75,
  cpuCrit: 90,
  memWarn: 80,
  memCrit: 92,
  powerWarn: 400,
  powerCrit: 600,
  fanMinWarn: 1500,
  fanMinCrit: 600,
};

// Vendor hardware manual defaults (matched against NetMon Hardware / OS / Title / sysDescr)
const HARDWARE_THRESHOLD_PROFILES: HardwareThresholdProfile[] = [
  {
    label: 'Huawei CloudEngine CE6881 / S6881',
    pattern: /\b(ce\s*6881|s\s*6881|6881|ce\s*68\d{2})\b/i,
    thresholds: {
      tempWarn: 60,
      tempCrit: 75,
      cpuWarn: 80,
      cpuCrit: 92,
      memWarn: 80,
      memCrit: 92,
      powerWarn: 350,
      powerCrit: 450,
      fanMinWarn: 2500,
      fanMinCrit: 1200,
    },
  },
  {
    label: 'Huawei OLT MA5800 / MA5600',
    pattern: /\b(ma58\d{2}|ma56\d{2}|smartax)\b/i,
    thresholds: {
      tempWarn: 55,
      tempCrit: 70,
      cpuWarn: 75,
      cpuCrit: 90,
      memWarn: 80,
      memCrit: 92,
      powerWarn: 600,
      powerCrit: 800,
      fanMinWarn: 2000,
      fanMinCrit: 1000,
    },
  },
  {
    label: 'Huawei NetEngine / Switch S57-S67',
    pattern: /\b(huawei|ne40|ne8000|netengine|s57\d{2}|s67\d{2}|ce\d{4})\b/i,
    thresholds: {
      tempWarn: 62,
      tempCrit: 78,
      cpuWarn: 80,
      cpuCrit: 92,
      memWarn: 80,
      memCrit: 92,
      powerWarn: 500,
      powerCrit: 700,
      fanMinWarn: 2200,
      fanMinCrit: 1000,
    },
  },
  {
    label: 'MikroTik CCR (Cloud Core Router)',
    pattern: /\b(ccr\s*\d{4}|cloud\s*core)\b/i,
    thresholds: {
      tempWarn: 65,
      tempCrit: 78,
      cpuWarn: 80,
      cpuCrit: 95,
      memWarn: 80,
      memCrit: 92,
      powerWarn: 120,
      powerCrit: 160,
      fanMinWarn: 2000,
      fanMinCrit: 800,
    },
  },
  {
    label: 'MikroTik CRS / RouterBOARD',
    pattern: /\b(mikrotik|routeros|crs\d{3}|rb\d{3,4})\b/i,
    thresholds: {
      tempWarn: 62,
      tempCrit: 75,
      cpuWarn: 80,
      cpuCrit: 95,
      memWarn: 80,
      memCrit: 92,
      powerWarn: 80,
      powerCrit: 120,
      fanMinWarn: 1800,
      fanMinCrit: 700,
    },
  },
  {
    label: 'Cisco Nexus / Catalyst / ASR',
    pattern: /\b(cisco|nexus|catalyst|asr\s*\d|isr\s*\d|ios-?xe|nx-?os)\b/i,
    thresholds: {
      tempWarn: 60,
      tempCrit: 75,
      cpuWarn: 80,
      cpuCrit: 92,
      memWarn: 80,
      memCrit: 92,
      powerWarn: 500,
      powerCrit: 750,
      fanMinWarn: 2500,
      fanMinCrit: 1200,
    },
  },
  {
    label: 'Juniper MX / EX / QFX / SRX',
    pattern: /\b(juniper|junos|mx\d{2,3}|qfx\d{4}|ex\d{4}|srx\d{3,4})\b/i,
    thresholds: {
      tempWarn: 60,
      tempCrit: 75,
      cpuWarn: 80,
      cpuCrit: 92,
      memWarn: 80,
      memCrit: 92,
      powerWarn: 500,
      powerCrit: 750,
      fanMinWarn: 2500,
      fanMinCrit: 1200,
    },
  },
  {
    label: 'ZTE OLT C300 / C320 / C600',
    pattern: /\b(zte|zxa10|c300|c320|c600|c620)\b/i,
    thresholds: {
      tempWarn: 55,
      tempCrit: 70,
      cpuWarn: 75,
      cpuCrit: 90,
      memWarn: 80,
      memCrit: 92,
      powerWarn: 450,
      powerCrit: 650,
      fanMinWarn: 2000,
      fanMinCrit: 1000,
    },
  },
  {
    label: 'Arista EOS / Switch',
    pattern: /\b(arista|dcs-7\d{3})\b/i,
    thresholds: {
      tempWarn: 60,
      tempCrit: 75,
      cpuWarn: 80,
      cpuCrit: 92,
      memWarn: 80,
      memCrit: 92,
      powerWarn: 450,
      powerCrit: 650,
      fanMinWarn: 2500,
      fanMinCrit: 1200,
    },
  },
  {
    label: 'Ubiquiti / EdgeRouter / UniFi',
    pattern: /\b(ubiquiti|ubnt|edgerouter|edgeswitch|unifi|airfiber)\b/i,
    thresholds: {
      tempWarn: 65,
      tempCrit: 80,
      cpuWarn: 80,
      cpuCrit: 95,
      memWarn: 80,
      memCrit: 92,
      powerWarn: 100,
      powerCrit: 150,
      fanMinWarn: 1500,
      fanMinCrit: 600,
    },
  },
  {
    label: 'Servidor Linux / Proxmox / Dell / HP',
    pattern: /\b(proxmox|linux|ubuntu|debian|poweredge|proliant|supermicro|vmware|esxi)\b/i,
    thresholds: {
      tempWarn: 70,
      tempCrit: 85,
      cpuWarn: 85,
      cpuCrit: 95,
      memWarn: 85,
      memCrit: 95,
      powerWarn: 500,
      powerCrit: 750,
      fanMinWarn: 1200,
      fanMinCrit: 500,
    },
  },
];

function resolveHardwareProfile(hintText: string): { label: string; thresholds: Required<NetMonThresholds> } {
  for (const prof of HARDWARE_THRESHOLD_PROFILES) {
    if (prof.pattern.test(hintText)) {
      return { label: prof.label, thresholds: { ...prof.thresholds } };
    }
  }
  return { label: 'Estándar de red (Genérico)', thresholds: { ...DEFAULT_THRESHOLDS } };
}

function mergeThresholds(
  base: Required<NetMonThresholds>,
  custom?: NetMonThresholds,
): Required<NetMonThresholds> {
  if (!custom) return { ...base };
  const pick = (v: number | undefined, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fb;
  return {
    tempWarn: pick(custom.tempWarn, base.tempWarn),
    tempCrit: pick(custom.tempCrit, base.tempCrit),
    cpuWarn: pick(custom.cpuWarn, base.cpuWarn),
    cpuCrit: pick(custom.cpuCrit, base.cpuCrit),
    memWarn: pick(custom.memWarn, base.memWarn),
    memCrit: pick(custom.memCrit, base.memCrit),
    powerWarn: pick(custom.powerWarn, base.powerWarn),
    powerCrit: pick(custom.powerCrit, base.powerCrit),
    fanMinWarn: pick(custom.fanMinWarn, base.fanMinWarn),
    fanMinCrit: pick(custom.fanMinCrit, base.fanMinCrit),
  };
}

function extractHardwareModel(overviewHtml: string, plainText: string): string | undefined {
  // LibreNMS overview rows: <td>Hardware</td><td>Huawei CE6881-48S6CQ</td>
  const hwRow = overviewHtml.match(
    /<t[dh][^>]*>\s*(?:Hardware|Model|Modelo|Platform|Plataforma)\s*<\/t[dh]>\s*<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/i,
  );
  if (hwRow) {
    const val = stripHtml(hwRow[1]).slice(0, 80);
    if (val && val.length >= 2 && !/^unknown$/i.test(val)) return val;
  }
  const hwText = plainText.match(/\b(?:Hardware|Model|Modelo)[:\s]+([A-Za-z0-9][A-Za-z0-9\s._/\-]{2,56})/i);
  if (hwText) {
    const val = hwText[1].replace(/\s+(?:Operating|OS|Version|Serial|Uptime|System).*$/i, '').trim();
    if (val.length >= 2) return val;
  }
  return undefined;
}

function normalizeDeviceUrl(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (/^\d+$/.test(s)) return `https://netmon.advantun.com/device/${s}`;
  if (/^https?:\/\//i.test(s)) return s.replace(/\/+$/, '');
  return `https://${s.replace(/\/+$/, '')}`;
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&deg;/gi, '°')
    .replace(/&#176;/gi, '°')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function classifySensorState(
  category: NetMonMetricCategory,
  value: string,
  rowHtml: string,
  thresholds: Required<NetMonThresholds> = DEFAULT_THRESHOLDS,
): 'ok' | 'warn' | 'crit' {
  const htmlLower = rowHtml.toLowerCase();
  const valLower = value.toLowerCase();
  if (
    htmlLower.includes('label-danger') ||
    htmlLower.includes('bg-danger') ||
    htmlLower.includes('text-danger') ||
    /\b(fail|failed|fault|critical|down|error|missing|offline|bad)\b/.test(valLower)
  ) {
    return 'crit';
  }
  if (
    htmlLower.includes('label-warning') ||
    htmlLower.includes('bg-warning') ||
    htmlLower.includes('text-warning') ||
    /\b(warn|warning|degraded)\b/.test(valLower)
  ) {
    return 'warn';
  }
  const numMatch = value.match(/-?\d+(?:\.\d+)?/);
  const num = numMatch ? Number(numMatch[0]) : NaN;
  if (Number.isFinite(num)) {
    if (category === 'temperature') {
      if (num >= thresholds.tempCrit) return 'crit';
      if (num >= thresholds.tempWarn) return 'warn';
    } else if (category === 'cpu') {
      if (num >= thresholds.cpuCrit) return 'crit';
      if (num >= thresholds.cpuWarn) return 'warn';
    } else if (category === 'memory') {
      if (num >= thresholds.memCrit) return 'crit';
      if (num >= thresholds.memWarn) return 'warn';
    } else if (category === 'psu' && /\bw\b|watt/i.test(valLower)) {
      if (num >= thresholds.powerCrit) return 'crit';
      if (num >= thresholds.powerWarn) return 'warn';
    } else if (category === 'fans') {
      if (num <= thresholds.fanMinCrit) return 'crit';
      if (num <= thresholds.fanMinWarn) return 'warn';
    }
  }
  return 'ok';
}

function inferCategoryFromText(text: string, hintCategory?: NetMonMetricCategory): NetMonMetricCategory {
  if (hintCategory) return hintCategory;
  const low = text.toLowerCase();
  if (/temp|°c|celsius|thermal|sfp.*temp|board.*temp/.test(low)) return 'temperature';
  if (/psu|power\s*supply|fuente|state|power\s*status|redundant/.test(low)) return 'psu';
  if (/cpu|processor|procesador|load/.test(low)) return 'cpu';
  if (/mem|ram|memory|pool/.test(low)) return 'memory';
  if (/volt|\d\s*v\b|vdc|vac/.test(low)) return 'voltage';
  if (/fan|rpm|ventilador/.test(low)) return 'fans';
  return 'temperature';
}

function extractSensorsFromHtml(
  html: string,
  hintCategory?: NetMonMetricCategory,
  thresholds: Required<NetMonThresholds> = DEFAULT_THRESHOLDS,
): NetMonSensorReading[] {
  const sensors: NetMonSensorReading[] = [];
  const seen = new Set<string>();

  const addSensor = (cat: NetMonMetricCategory, rawName: string, rawVal: string, rowHtml: string) => {
    const name = stripHtml(rawName).slice(0, 72);
    const value = stripHtml(rawVal).slice(0, 48);
    if (!name || !value) return;
    if (name.length < 2 || /^(sensor|description|current|value|metric|status|graph)$/i.test(name)) return;
    const key = `${cat}:${name.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    sensors.push({
      id: key,
      category: cat,
      name,
      value,
      state: classifySensorState(cat, value, rowHtml, thresholds),
    });
  };

  // Pattern 1: HTML table rows (LibreNMS / Observium health & overview tables)
  const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;
  while ((trMatch = trRegex.exec(html)) !== null) {
    const rowHtml = trMatch[1];
    const cells: string[] = [];
    const tdRegex = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi;
    let tdMatch: RegExpExecArray | null;
    while ((tdMatch = tdRegex.exec(rowHtml)) !== null) {
      cells.push(stripHtml(tdMatch[1]));
    }
    if (cells.length < 2) continue;

    // Look for a cell with a measurement value (°C, V, RPM, %, W, OK/Active/Fail)
    const valIdx = cells.findIndex(
      (c, i) =>
        i > 0 &&
        /(\d+(?:\.\d+)?\s*(?:°\s*C|C\b|%|V\b|mV\b|RPM\b|W\b|A\b|dBm\b)|\b(?:OK|Active|Normal|Good|Up|Down|Fail|Fault|Warning|Running|Present|Absent)\b)/i.test(
          c,
        ),
    );
    if (valIdx >= 1) {
      const label = cells.slice(0, valIdx).find((c) => c.length >= 2) || cells[0];
      const val = cells[valIdx];
      const cat = inferCategoryFromText(`${label} ${val}`, hintCategory);
      if (hintCategory || /°\s*C|psu|power|cpu|processor|mem|ram|volt|rpm|fan|temp/i.test(`${label} ${val}`)) {
        addSensor(cat, label, val, rowHtml);
      }
    }
  }

  // Pattern 2: LibreNMS panel/card divs with sensor title + badge span
  const cardRegex = /<div[^>]+class="[^"]*(?:panel-heading|health-bar|sensor|list-group-item)[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  let cMatch: RegExpExecArray | null;
  while ((cMatch = cardRegex.exec(html)) !== null) {
    const block = cMatch[1];
    const text = stripHtml(block);
    const m = text.match(/^(.{2,55}?)\s+(-?\d+(?:\.\d+)?\s*(?:°\s*C|%|V|RPM|W)|\b(?:OK|Active|Normal|Fail|Fault|Down|Up)\b)$/i);
    if (m) {
      const cat = inferCategoryFromText(`${m[1]} ${m[2]}`, hintCategory);
      addSensor(cat, m[1], m[2], block);
    }
  }

  return sensors;
}

export class NetMonMonitorService {
  private state: NetMonMonitorState = {
    loading: false,
    intervalSec: 300,
    intervalMin: 5,
    devices: [],
  };
  private timer: NodeJS.Timeout | null = null;
  private isPolling = false;

  constructor(
    private getConfig: () => AppConfig,
    private onStateUpdated: (state: NetMonMonitorState) => void,
  ) {}

  private resolveIntervalSec(cfg: AppConfig): number {
    if (typeof cfg.netmonMonitorIntervalSec === 'number' && Number.isFinite(cfg.netmonMonitorIntervalSec)) {
      return Math.max(5, Math.min(86400, Math.round(cfg.netmonMonitorIntervalSec)));
    }
    if (typeof cfg.netmonMonitorIntervalMin === 'number' && Number.isFinite(cfg.netmonMonitorIntervalMin)) {
      return Math.max(5, Math.min(86400, Math.round(cfg.netmonMonitorIntervalMin * 60)));
    }
    return 300;
  }

  public getState(): NetMonMonitorState {
    return { ...this.state, devices: [...this.state.devices] };
  }

  private emit(): void {
    this.onStateUpdated(this.getState());
  }

  public start(): void {
    this.reschedule();
    const devices = this.getConfig().netmonDevices ?? [];
    if (devices.length > 0) {
      setTimeout(() => void this.refreshAll(), 4000);
    }
  }

  public reschedule(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    const intervalSec = this.resolveIntervalSec(this.getConfig());
    this.state.intervalSec = intervalSec;
    this.state.intervalMin = Math.max(1, Math.round(intervalSec / 60));
    this.timer = setInterval(() => {
      const devs = this.getConfig().netmonDevices ?? [];
      if (devs.length > 0) {
        void this.refreshAll();
      }
    }, intervalSec * 1000);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async fetchWithNetMonSession(url: string): Promise<{ ok: boolean; status: number; text: string; finalUrl: string }> {
    const ses = session.fromPartition('persist:advantun-default');
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 14_000);
    try {
      const res = await ses.fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        },
      });
      const text = await res.text();
      return { ok: res.ok, status: res.status, text, finalUrl: res.url || url };
    } catch {
      return { ok: false, status: 0, text: '', finalUrl: url };
    } finally {
      clearTimeout(t);
    }
  }

  public async probeDevice(rawUrl: string, cfgItem?: NetMonDeviceConfig): Promise<NetMonDeviceSnapshot> {
    const url = normalizeDeviceUrl(rawUrl);
    const idMatch = url.match(/\/device\/(\d+)/i);
    const deviceId = cfgItem?.id || (idMatch ? `dev-${idMatch[1]}` : `dev-${Date.now()}`);
    const fallbackName = cfgItem?.name || (idMatch ? `Equipo #${idMatch[1]}` : url);

    if (!url) {
      return {
        deviceId,
        url: rawUrl,
        name: fallbackName,
        status: 'unknown',
        sensors: [],
        lastUpdatedAt: Date.now(),
        error: 'URL inválida',
      };
    }

    const baseUrl = url.replace(/\/tab=.*$/i, '');
    const overview = await this.fetchWithNetMonSession(baseUrl);
    if (!overview.ok || !overview.text) {
      return {
        deviceId,
        url: baseUrl,
        name: fallbackName,
        status: 'unknown',
        sensors: [],
        lastUpdatedAt: Date.now(),
        error: overview.status > 0 ? `HTTP ${overview.status}` : 'No se pudo conectar con NetMon',
      };
    }

    // Detect if redirected to login screen
    if (
      /\/login\b/i.test(overview.finalUrl) ||
      (/<input[^>]+type=["']password["']/i.test(overview.text) && /login|iniciar\s*sesi/i.test(overview.text))
    ) {
      return {
        deviceId,
        url: baseUrl,
        name: fallbackName,
        status: 'unknown',
        sensors: [],
        lastUpdatedAt: Date.now(),
        needsLogin: true,
        error: 'Iniciá sesión en la plataforma NetMon para leer los sensores de este equipo.',
      };
    }

    // Extract device title / hostname
    const titleMatch =
      overview.text.match(/<span[^>]+class="[^"]*device-hostname[^"]*"[^>]*>([\s\S]*?)<\/span>/i) ||
      overview.text.match(/<h[1-3][^>]*class="[^"]*panel-title[^"]*"[^>]*>([\s\S]*?)<\/h[1-3]>/i) ||
      overview.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const parsedTitle = titleMatch
      ? stripHtml(titleMatch[1]).replace(/\s*[-|]\s*(LibreNMS|NetMon|Observium).*$/i, '').trim()
      : '';
    const deviceName = cfgItem?.name?.trim() || parsedTitle || fallbackName;

    // Extract status, hardware model & vendor-manual threshold profile
    const plain = stripHtml(overview.text);
    const hardwareModel = extractHardwareModel(overview.text, plain);
    const hwProfile = resolveHardwareProfile(`${hardwareModel || ''} ${deviceName} ${plain.slice(0, 1800)}`);
    const effectiveThresholds = mergeThresholds(hwProfile.thresholds, cfgItem?.thresholds);

    const status: 'up' | 'down' | 'unknown' = /\bdevice\s+down\b|status[^a-z]{1,10}down|label-danger[^>]*>\s*down/i.test(
      overview.text,
    )
      ? 'down'
      : /\buptime\b|label-success[^>]*>\s*up|\bstatus[^a-z]{1,10}up\b/i.test(overview.text)
        ? 'up'
        : 'unknown';

    const uptimeMatch = plain.match(/Uptime[:\s]+([0-9]+\s*(?:d|days?|días?|h|hours?|m|min)[^,\n|]{0,36})/i);
    const uptime = uptimeMatch ? uptimeMatch[1].trim() : undefined;

    // Fetch health sub-tabs in parallel (LibreNMS standard routes)
    const metricTabs: Array<{ path: string; cat: NetMonMetricCategory }> = [
      { path: `${baseUrl}/tab=health/metric=temperature/`, cat: 'temperature' },
      { path: `${baseUrl}/tab=health/metric=state/`, cat: 'psu' },
      { path: `${baseUrl}/tab=health/metric=power/`, cat: 'psu' },
      { path: `${baseUrl}/tab=health/metric=processor/`, cat: 'cpu' },
      { path: `${baseUrl}/tab=health/metric=mempool/`, cat: 'memory' },
      { path: `${baseUrl}/tab=health/metric=voltage/`, cat: 'voltage' },
      { path: `${baseUrl}/tab=health/metric=fanspeed/`, cat: 'fans' },
    ];

    const subResults = await Promise.all(
      metricTabs.map(async (m) => {
        const r = await this.fetchWithNetMonSession(m.path);
        return r.ok && r.text ? extractSensorsFromHtml(r.text, m.cat, effectiveThresholds) : [];
      }),
    );

    const allSensors: NetMonSensorReading[] = [];
    const seenIds = new Set<string>();
    const pushSensors = (list: NetMonSensorReading[]) => {
      for (const s of list) {
        if (!seenIds.has(s.id)) {
          seenIds.add(s.id);
          allSensors.push(s);
        }
      }
    };

    pushSensors(extractSensorsFromHtml(overview.text, undefined, effectiveThresholds));
    for (const list of subResults) pushSensors(list);

    // Extract aggregate CPU & Memory %
    const cpuSensor = allSensors.find((s) => s.category === 'cpu');
    const memSensor = allSensors.find((s) => s.category === 'memory');
    const cpuNum = cpuSensor ? parseFloat(cpuSensor.value.replace(',', '.')) : NaN;
    const memNum = memSensor ? parseFloat(memSensor.value.replace(',', '.')) : NaN;

    return {
      deviceId,
      url: baseUrl,
      name: deviceName,
      status,
      hardwareModel,
      detectedProfileLabel: hwProfile.label,
      effectiveThresholds,
      uptime,
      cpuPct: Number.isFinite(cpuNum) ? Math.round(cpuNum) : null,
      memPct: Number.isFinite(memNum) ? Math.round(memNum) : null,
      sensors: allSensors,
      lastUpdatedAt: Date.now(),
    };
  }

  public async refreshAll(): Promise<NetMonMonitorState> {
    if (this.isPolling) return this.getState();
    const cfg = this.getConfig();
    const deviceCfgs = Array.isArray(cfg.netmonDevices) ? cfg.netmonDevices : [];
    const intervalSec = this.resolveIntervalSec(cfg);
    const intervalMin = Math.max(1, Math.round(intervalSec / 60));

    if (deviceCfgs.length === 0) {
      this.state = {
        loading: false,
        intervalSec,
        intervalMin,
        lastPollAt: Date.now(),
        devices: [],
      };
      this.emit();
      return this.getState();
    }

    this.isPolling = true;
    this.state = { ...this.state, loading: true, intervalSec, intervalMin };
    this.emit();

    try {
      const results = await Promise.all(deviceCfgs.map((d) => this.probeDevice(d.url, d)));
      this.state = {
        loading: false,
        intervalSec,
        intervalMin,
        lastPollAt: Date.now(),
        devices: results,
      };
    } finally {
      this.isPolling = false;
      this.emit();
    }

    return this.getState();
  }
}
