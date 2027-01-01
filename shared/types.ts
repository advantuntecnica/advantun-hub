export type LocalToolKind = 'winbox4' | 'winbox3' | 'putty' | 'thedude' | 'anydesk' | 'custom';
export type AppLanguage = 'es' | 'en';
export type VaultProfileType = 'both' | 'user' | 'pass';
export type NotificationSoundStyle =
  | 'crystal-chime'
  | 'warm-marimba'
  | 'facebook-classic'
  | 'bubble-pop'
  | 'soft-chime';
export type AppTheme =
  | 'win95'
  | 'win95-dark'
  | 'dark'
  | 'light'
  | 'custom';

export interface CustomThemeConfig {
  bgApp: string;
  bgSidebar: string;
  bgSurface: string;
  accent: string;
  textPrimary: string;
  radiusPx: number;
  isDark: boolean;
}

export const DEFAULT_CUSTOM_THEME: CustomThemeConfig = {
  bgApp: '#0f111a',
  bgSidebar: '#141726',
  bgSurface: '#1b1f33',
  accent: '#a855f7',
  textPrimary: '#f1f5f9',
  radiusPx: 7,
  isDark: true,
};
export type PlatformCategory = 'noc' | 'gestion' | 'comunicacion' | 'infra' | 'ia' | 'otros';
export type PlatformViewMode = 'cards' | 'compact' | 'grid';
export type SidebarPosition = 'left' | 'right' | 'top' | 'bottom';
export type UiEffectsLevel = 'full' | 'reduced' | 'off';

export interface ShiftNoteItem {
  id: string;
  title: string;
  content: string;
  pinned?: boolean;
  color?: string;
  updatedAt: number;
}

export type ReminderPriority = 'low' | 'normal' | 'high';

export interface ReminderItem {
  id: string;
  title: string;
  notes?: string;
  dueAt?: number | null;
  priority: ReminderPriority;
  completed: boolean;
  completedAt?: number | null;
  notifiedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface ActivityHistoryItem {
  id: string;
  kind: 'web' | 'subtab' | 'quickweb' | 'tool' | 'nettools' | 'google';
  title: string;
  subtitle?: string;
  itemId?: string;
  parentWebId?: string;
  url?: string;
  toolId?: string;
  target?: string;
  color?: string;
  icon?: string;
  action?: 'opened' | 'closed';
  timestamp: number;
}
export type NetToolTab = 'ping' | 'tracert' | 'winmtr' | 'ipscan' | 'whois' | 'ipcheck' | 'macvendor' | 'dns-ports' | 'speedtest';
export type CompanionCharacterId = 'clippy' | 'merlin';
export type CompanionMood = 'idle' | 'curious' | 'thinking' | 'happy' | 'idea' | 'concerned' | 'surprised';

export const TOOLS_ITEM_ID = '__tools__';
export const GOOGLE_HUB_ITEM_ID = '__google_hub__';
export const LOCAL_DRIVE_ITEM_ID = '__local_drive__';
export const GOOGLE_WORKSPACE_TOOL_ID = '__google_workspace__';
export const OUTLOOK_TOOL_ID = '__outlook_native__';

export interface LocalDriveRootInfo {
  available: boolean;
  rootPath: string;
  driveLetter?: string;
  label: string;
  allRoots: Array<{ path: string; label: string }>;
  driveAppPath?: string;
}

export type NetMonMetricCategory = 'temperature' | 'psu' | 'cpu' | 'memory' | 'voltage' | 'fans' | 'uptime';

export interface NetMonThresholds {
  tempWarn?: number;
  tempCrit?: number;
  cpuWarn?: number;
  cpuCrit?: number;
  memWarn?: number;
  memCrit?: number;
  powerWarn?: number;
  powerCrit?: number;
  fanMinWarn?: number;
  fanMinCrit?: number;
}

export interface NetMonDeviceConfig {
  id: string;
  url: string;
  name?: string;
  enabledMetrics: NetMonMetricCategory[];
  /** Si está definido y no vacío, filtra solo los sensores cuyos nombres/IDs estén seleccionados aquí. */
  selectedSensors?: string[];
  /** Umbrales personalizados opcionales (si se dejan vacíos se usa el perfil del manual del equipo detectado). */
  thresholds?: NetMonThresholds;
}

export interface NetMonSensorReading {
  id: string;
  category: NetMonMetricCategory;
  name: string;
  value: string;
  state: 'ok' | 'warn' | 'crit';
}

export interface NetMonDeviceSnapshot {
  deviceId: string;
  url: string;
  name: string;
  status: 'up' | 'down' | 'unknown';
  hardwareModel?: string;
  detectedProfileLabel?: string;
  effectiveThresholds?: Required<NetMonThresholds>;
  uptime?: string;
  cpuPct?: number | null;
  memPct?: number | null;
  sensors: NetMonSensorReading[];
  lastUpdatedAt: number;
  needsLogin?: boolean;
  error?: string;
}

export interface NetMonMonitorState {
  loading: boolean;
  intervalSec: number;
  intervalMin: number;
  lastPollAt?: number;
  devices: NetMonDeviceSnapshot[];
}

export interface LocalDriveEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  sizeBytes: number;
  modifiedAt: number;
  ext: string;
}

export type GoogleHubTab = 'gmail' | 'drive' | 'calendar' | 'sheets';

export interface GoogleOAuthStatus {
  configured: boolean;
  connected: boolean;
  needsReconnect: boolean;
  clientIdHint?: string;
  hasClientSecret: boolean;
  email?: string;
  name?: string;
  picture?: string;
  connectedAt?: number;
  unreadGmailCount?: number;
  lastError?: string;
}

export interface GoogleMailSummary {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  snippet: string;
  date: string;
  timestamp: number;
  unread: boolean;
  starred: boolean;
  labelIds: string[];
  hasAttachments: boolean;
}

export interface GoogleMailDetail extends GoogleMailSummary {
  cc?: string;
  replyTo?: string;
  bodyText: string;
  bodyHtml?: string;
}

export interface GoogleMailSendRequest {
  to: string;
  cc?: string;
  subject: string;
  body: string;
  threadId?: string;
  inReplyTo?: string;
}

export interface GoogleDriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: number;
  webViewLink?: string;
  parents?: string[];
  isFolder: boolean;
  isSheet: boolean;
  starred?: boolean;
  ownerName?: string;
}

export interface GoogleCalendarEvent {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  start: string;
  end: string;
  allDay: boolean;
  htmlLink?: string;
  hangoutLink?: string;
  status?: string;
  attendeesCount?: number;
}

export interface GoogleCalendarCreateRequest {
  summary: string;
  date: string;
  startTime?: string;
  endTime?: string;
  allDay?: boolean;
  description?: string;
  location?: string;
}

export interface GoogleSheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  colCount: number;
}

export interface GoogleSheetData {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl?: string;
  sheets: GoogleSheetTabInfo[];
  activeSheet: string;
  values: string[][];
}

export interface GoogleApiResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
  needsReconnect?: boolean;
}

export interface GoogleWorkspaceAppPreset {
  id: string;
  name: string;
  shortName: string;
  url: string;
  color: string;
  icon: string;
  keywords: string;
}

export const GOOGLE_WORKSPACE_APPS: GoogleWorkspaceAppPreset[] = [
  {
    id: 'gmail',
    name: 'Gmail (Outlook)',
    shortName: 'Gmail',
    url: 'https://mail.google.com/',
    color: '#ea4335',
    icon: 'mail',
    keywords: 'google gmail correo mail email bandeja outlook',
  },
  {
    id: 'sheets',
    name: 'Planillas',
    shortName: 'Planillas',
    url: 'https://docs.google.com/spreadsheets/',
    color: '#0f9d58',
    icon: 'sheet',
    keywords: 'google planillas sheets excel hojas calculo',
  },
  {
    id: 'docs',
    name: 'Docs',
    shortName: 'Docs',
    url: 'https://docs.google.com/document/',
    color: '#4285f4',
    icon: 'filetext',
    keywords: 'google docs documentos texto word',
  },
  {
    id: 'drive',
    name: 'Drive (Nativo)',
    shortName: 'Drive',
    url: 'https://drive.google.com/',
    color: '#1a73e8',
    icon: 'folder',
    keywords: 'google drive archivos nube documentos carpetas nativo',
  },
];

export type GoogleBrowserEngine = 'auto' | 'edge' | 'brave' | 'chrome';

export interface DetectedBrowserEntry {
  kind: 'edge' | 'brave' | 'chrome';
  name: string;
  shortName: string;
  path: string;
  description: string;
}

export interface GoogleBrowserInfo {
  available: boolean;
  selectedPreference: GoogleBrowserEngine;
  kind: 'edge' | 'brave' | 'chrome' | 'none';
  name: string;
  shortName: string;
  path: string;
  profileDir: string;
  installedBrowsers: DetectedBrowserEntry[];
}

export interface GoogleWorkspaceOpenRequest {
  url?: string;
  label?: string;
  pane?: 'left' | 'right';
  external?: boolean;
  newTab?: boolean;
}

export interface GoogleWorkspaceOpenResult {
  ok: boolean;
  sessionId?: string;
  reused?: boolean;
  openedInDetached?: boolean;
  browserName?: string;
  error?: string;
}

export function isDarkTheme(theme: AppTheme | undefined, customTheme?: CustomThemeConfig): boolean {
  if (theme === 'custom') return customTheme ? customTheme.isDark : true;
  return theme !== 'win95' && theme !== 'light';
}

export interface WebAppItem {
  id: string;
  name: string;
  subtitle?: string;
  url: string;
  color: string;
  icon?: string;
  /** Data URL del favicon extraído automáticamente del sitio (se persiste entre reinicios). */
  faviconDataUrl?: string;
  isolatedSession?: boolean;
  ignoreCertErrors?: boolean;
  notificationsEnabled?: boolean;
  keepAliveInBackground?: boolean;
  useNativeBrowser?: boolean;
  monitorHint?: string;
  isTemporary?: boolean;
  /** Categoría visual de la plataforma para organizar/filtrar en la barra lateral. */
  category?: PlatformCategory;
  /** Fijada arriba como favorita. */
  pinned?: boolean;
  /** Silenciar audio de esta plataforma (webContents.setAudioMuted). */
  muted?: boolean;
  /** Auto-recarga periódica en segundos (0 = desactivada, 30 / 60 / 300 / 900). */
  autoReloadSeconds?: number;
  /** CSS personalizado opcional que se inyecta al cargar la página. */
  customCss?: string;
}

export interface SubTabItem {
  id: string;
  parentWebId: string;
  title: string;
  url: string;
  favicon?: string;
}

export interface SubTabsSnapshot {
  tabsByParent: Record<string, SubTabItem[]>;
  activeByParent: Record<string, string>;
}

export interface LocalToolItem {
  id: string;
  name: string;
  subtitle?: string;
  path: string;
  kind: LocalToolKind;
  defaultArgs?: string;
  color: string;
  icon?: string;
  embedInApp?: boolean;
  /** Si es true, esta app .exe aparece arriba en la lista de Plataformas (ej. WhatsApp Desktop junto a WhatsApp Web). */
  showInPlatforms?: boolean;
  exists?: boolean;
}

export interface EmbeddedSession {
  id: string;
  toolId: string;
  toolName: string;
  target?: string;
  title: string;
  pid: number;
  status: 'starting' | 'ready' | 'failed';
  error?: string;
  color: string;
  icon?: string;
}

export interface SavedHost {
  id: string;
  label: string;
  address: string;
  toolId?: string;
  protocol?: 'ssh' | 'telnet' | 'http' | 'https';
  notes?: string;
}

export interface RecentTarget {
  address: string;
  toolId: string;
  protocol?: 'ssh' | 'telnet' | 'http' | 'https';
  timestamp: number;
}

export interface WindowBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized?: boolean;
}

export interface AppConfig {
  webs: WebAppItem[];
  tools: LocalToolItem[];
  savedHosts: SavedHost[];
  recentTargets: RecentTarget[];
  theme: AppTheme;
  customTheme?: CustomThemeConfig;
  language: AppLanguage;
  uiStyleVersion?: number;
  sidebarCollapsed: boolean;
  sidebarPosition?: SidebarPosition;
  activeWebId: string | null;
  splitEnabled: boolean;
  splitRightWebId: string | null;
  splitRatio: number;
  focusedPane: 'left' | 'right';
  notificationSoundEnabled: boolean;
  notificationSoundStyle: NotificationSoundStyle;
  notificationVolume?: number;
  companionEnabled?: boolean;
  companionCharacter?: CompanionCharacterId;
  companionModel?: string;
  googleBrowserEngine?: GoogleBrowserEngine;
  /** Zoom general de la interfaz de Advantun Hub (0.5 - 2.0, 1 = 100%). */
  uiZoom?: number;
  /** Activa el diseño experimental reorganizado de la interfaz (barra unificada, sidebar optimizada y barra inferior de entorno). */
  experimentalLayout?: boolean;
  /** Modo de visualización de plataformas en la barra lateral: tarjetas, compacto o grilla. */
  platformViewMode?: PlatformViewMode;
  /** Agrupar plataformas por categoría en la barra lateral. */
  platformGroupByCategory?: boolean;
  /** Nivel de efectos visuales y micro-interacciones de la interfaz. */
  uiEffects?: UiEffectsLevel;
  /** Notas de turno / scratchpad rápido con detección inteligente de IPs y URLs. */
  shiftNotes?: ShiftNoteItem[];
  /** Recordatorios personales locales del usuario (sin sincronización ni uso compartido). */
  reminders?: ReminderItem[];
  /** Historial de las últimas 20 actividades (webs, pestañas, herramientas .exe) para reabrir fácilmente. */
  activityHistory?: ActivityHistoryItem[];
  /** Experimental: embebe el navegador real de Google en modo app sin barra de direcciones ni pestañas (--app). */
  experimentalNativeEmbedMode?: boolean;
  /** Ruta personalizada opcional para la carpeta montada de Google Drive para Escritorio. */
  localDriveRootPath?: string;
  /** Ruta personalizada opcional para Outlook nativo de Windows. */
  nativeOutlookPath?: string;
  /** Radio de bordes global de la interfaz (px, 0-14) aplicable a TODOS los temas. */
  uiRadiusPx?: number;
  /** Dispositivos de NetMon (ej. https://netmon.advantun.com/device/33) para el panel de Monitorización. */
  netmonDevices?: NetMonDeviceConfig[];
  /** Intervalo de consulta de Monitorización NetMon en segundos (configurable a mano, mín. 5s). */
  netmonMonitorIntervalSec?: number;
  /** Legacy: intervalo en minutos (se migra automáticamente a netmonMonitorIntervalSec). */
  netmonMonitorIntervalMin?: number;
  windowBounds?: WindowBounds;
}

export interface WebLoadError {
  code: number;
  description: string;
  validatedURL: string;
  isCertError?: boolean;
}

export interface WebRuntimeState {
  id: string;
  loaded: boolean;
  loading: boolean;
  url: string;
  title: string;
  favicon?: string;
  canGoBack: boolean;
  canGoForward: boolean;
  zoomFactor: number;
  unreadCount: number;
  lastNotificationText?: string;
  isMuted?: boolean;
  isAudible?: boolean;
  autoReloadSeconds?: number;
  error?: WebLoadError | null;
}

/**
 * Evento emitido por los detectores internos de plataformas (SuricataCX, Ordy) que corren dentro de la página web.
 * Viaja: página -> webPreload -> IPC 'web:platform-notification' -> ViewManager.handlePlatformNotification.
 */
export interface PlatformNotificationPayload {
  platform: 'suricata' | 'ordy';
  /** 'chat-message' (Suricata) | 'data-change' | 'realtime' | 'dom-change' (Ordy) */
  kind: string;
  title: string;
  body?: string;
  /** Cantidad de novedades agrupadas en el evento (>= 1). */
  count?: number;
  /** Sección detectada (p. ej. 'Calendario / Agenda'). */
  section?: string;
  /** true si el cambio ocurrió en lo que el usuario está viendo ahora mismo (se silencia si la ventana está enfocada). */
  inOpenView?: boolean;
}

export interface WebNotificationEvent {
  webId: string;
  webName: string;
  title: string;
  body?: string;
  unreadCount: number;
  timestamp: number;
}

export interface LayoutRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportLayout {
  visible: boolean;
  left: LayoutRect | null;
  right: LayoutRect | null;
  windowWidth?: number;
  windowHeight?: number;
}

export interface FindResultEvent {
  webId: string;
  activeMatchOrdinal: number;
  matches: number;
  finalUpdate: boolean;
}

export interface AppToastEvent {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message?: string;
  actionLabel?: string;
  actionType?: 'open-path' | 'show-in-folder' | 'open-settings' | 'focus-web' | 'open-google-workspace' | 'start-app-update' | 'install-app-update' | 'open-reminders';
  actionPayload?: string;
}

export interface AppUpdateInfo {
  version: string;
  shortVersion?: string;
  fileId: string;
  fileName: string;
  downloadUrl: string;
  sizeBytes?: number;
  sha256?: string;
  notes?: string;
  publishedAt?: string;
}

export type AppUpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up-to-date'
  | 'downloading'
  | 'downloaded'
  | 'installing'
  | 'error';

export interface AppUpdateState {
  status: AppUpdateStatus;
  currentVersion: string;
  availableUpdate?: AppUpdateInfo | null;
  progressPercent: number;
  downloadedBytes: number;
  totalBytes: number;
  downloadedPath?: string;
  targetInstallPath?: string;
  error?: string;
  lastCheckedAt?: number;
  isPortable: boolean;
}

export interface AppDataPathsInfo {
  userDataDir: string;
  configFile: string;
  vaultFile: string;
  customVaultFile: string;
  googleProfileDir: string;
  executablePath: string;
  isPortable: boolean;
}

export interface LaunchToolRequest {
  toolId: string;
  target?: string;
  protocol?: 'ssh' | 'telnet';
  extraArgs?: string;
  external?: boolean;
}

export interface LaunchToolResult {
  ok: boolean;
  error?: string;
  launchedCommand?: string;
  sessionId?: string;
  embedded?: boolean;
}

export interface VaultEntrySummary {
  id: string;
  name: string;
  url: string;
  hostname: string;
  username: string;
  note?: string;
  hasUsername: boolean;
  hasPassword: boolean;
  profileType: VaultProfileType;
}

export interface VaultEntryInput {
  id?: string;
  name: string;
  url?: string;
  username?: string;
  password?: string;
  clearPassword?: boolean;
  profileType?: VaultProfileType;
  note?: string;
}

export interface CustomProfileSummary {
  id: string;
  name: string;
  username: string;
  note?: string;
  hasUsername: boolean;
  hasPassword: boolean;
  profileType: VaultProfileType;
}

export interface CustomProfileInput {
  id?: string;
  name: string;
  username?: string;
  password?: string;
  clearPassword?: boolean;
  profileType?: VaultProfileType;
  note?: string;
}

export interface CredentialConflictMatch {
  id: string;
  name: string;
  username: string;
  sameUser: boolean;
  samePassword: boolean;
}

export interface CredentialSavePromptEvent {
  id: string;
  url: string;
  hostname: string;
  pageTitle: string;
  username: string;
  password: string;
  existingVaultMatch?: CredentialConflictMatch;
  existingCustomMatch?: CredentialConflictMatch;
}

export interface DisplayMonitorInfo {
  id: number;
  index: number;
  label: string;
  primary: boolean;
  bounds: LayoutRect;
  workArea: LayoutRect;
  scaleFactor: number;
}

export interface WorkspaceWindowState {
  id: string;
  index: number;
  isMain: boolean;
  title: string;
  displayId: number;
  displayIndex: number;
  items: string[];
  activeItemId: string | null;
  splitEnabled: boolean;
  splitRightItemId: string | null;
  splitRatio: number;
  focusedPane: 'left' | 'right';
  isMaximized: boolean;
}

export interface MultiScreenSnapshot {
  displays: DisplayMonitorInfo[];
  windows: WorkspaceWindowState[];
}

export interface SecondaryBootstrapPayload {
  config: AppConfig;
  multiSnap: MultiScreenSnapshot;
  webStates: Record<string, WebRuntimeState>;
  quickWebs: WebAppItem[];
  subTabs: SubTabsSnapshot;
  embeddedSessions: EmbeddedSession[];
  customVaultCount: number;
  googleBrowserLabel: string;
}

export type MultiScreenPreset =
  | 'dual-monitors'
  | 'triple-monitors'
  | 'side-by-side'
  | 'gather-all';

export interface VaultAutofillResult {
  ok: boolean;
  filledUser?: boolean;
  filledPass?: boolean;
  mode?: 'web' | 'terminal' | 'win32' | 'uia' | 'none';
  targetLabel?: string;
  error?: string;
}

export interface VaultPopupAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VaultActiveContext {
  kind: 'web' | 'embedded' | 'tools' | 'none';
  label: string;
  url?: string;
}

export interface VaultImportResult {
  ok: boolean;
  imported: number;
  skipped: number;
  error?: string;
}

export interface LocalNetInterface {
  name: string;
  address: string;
  family: 'IPv4' | 'IPv6';
  netmask: string;
  cidr: string | null;
  mac: string;
  internal: boolean;
  rangeStart?: string;
  rangeEnd?: string;
}

export interface PingRequest {
  jobId?: string;
  target: string;
  count: number; // 0 = continuous
  intervalMs: number;
  timeoutMs: number;
  size: number;
  ttl: number;
  dontFragment: boolean;
  sourceAddress?: string;
  ipVersion: 'auto' | '4' | '6';
  resolveHostname: boolean;
}

export interface TracertRequest {
  jobId?: string;
  target: string;
  maxHops: number;
  probesPerHop: number;
  timeoutMs: number;
  size: number;
  sourceAddress?: string;
  ipVersion: 'auto' | '4' | '6';
  resolveHostnames: boolean;
}

export interface IpScanRequest {
  jobId?: string;
  startIp: string;
  endIp: string;
  timeoutMs: number;
  pingCount: number;
  size: number;
  threads: number;
  sourceAddress?: string;
  resolveHostnames: boolean;
  fetchMac: boolean;
  portsCsv: string;
  portTimeoutMs: number;
  scanDeadPorts: boolean;
  aliveOnlyEmit?: boolean;
}

export interface PortScanRequest {
  jobId?: string;
  target: string;
  portsCsv: string;
  timeoutMs: number;
  sourceAddress?: string;
  grabBanner: boolean;
}

export interface DnsLookupRequest {
  target: string;
  recordType: 'ALL' | 'A' | 'AAAA' | 'CNAME' | 'MX' | 'NS' | 'TXT' | 'PTR' | 'SOA';
  dnsServer?: string;
}

export interface DnsRecordRow {
  type: string;
  value: string;
  extra?: string;
}

export interface DnsLookupResult {
  ok: boolean;
  target: string;
  dnsServer: string;
  elapsedMs: number;
  records: DnsRecordRow[];
  error?: string;
}

export type NetToolsEvent =
  | {
      kind: 'ping-start';
      jobId: string;
      resolvedIp: string;
      hostname: string;
      size: number;
    }
  | {
      kind: 'ping-reply';
      jobId: string;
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
  | {
      kind: 'ping-done';
      jobId: string;
      sent: number;
      received: number;
      lost: number;
      minMs: number;
      avgMs: number;
      maxMs: number;
      jitterMs: number;
    }
  | {
      kind: 'ping-error';
      jobId: string;
      message: string;
    }
  | {
      kind: 'trace-start';
      jobId: string;
      resolvedIp: string;
      hostname: string;
      maxHops: number;
    }
  | {
      kind: 'trace-probe';
      jobId: string;
      hop: number;
      probeIdx: number;
      ok: boolean;
      reached: boolean;
      replyIp: string;
      rttMs: number;
      statusCode: number;
      statusText: string;
    }
  | {
      kind: 'trace-host';
      jobId: string;
      hop: number;
      replyIp: string;
      hostname: string;
    }
  | {
      kind: 'trace-done';
      jobId: string;
      reached: boolean;
      totalHops: number;
    }
  | {
      kind: 'trace-error';
      jobId: string;
      message: string;
    }
  | {
      kind: 'scan-start';
      jobId: string;
      totalHosts: number;
      startIp: string;
      endIp: string;
    }
  | {
      kind: 'scan-host';
      jobId: string;
      ip: string;
      alive: boolean;
      rttMs: number;
      ttl: number;
      hostname: string;
      mac: string;
      vendor: string;
      openPorts: number[];
      packets: string;
    }
  | {
      kind: 'scan-progress';
      jobId: string;
      scanned: number;
      total: number;
      aliveCount: number;
    }
  | {
      kind: 'scan-done';
      jobId: string;
      scanned: number;
      total: number;
      aliveCount: number;
      elapsedMs: number;
    }
  | {
      kind: 'scan-error';
      jobId: string;
      message: string;
    }
  | {
      kind: 'port-start';
      jobId: string;
      resolvedIp: string;
      totalPorts: number;
    }
  | {
      kind: 'port-result';
      jobId: string;
      port: number;
      state: 'open' | 'closed' | 'timeout';
      rttMs: number;
      service: string;
      banner: string;
    }
  | {
      kind: 'port-done';
      jobId: string;
      openCount: number;
      totalPorts: number;
      elapsedMs: number;
    }
  | {
      kind: 'port-error';
      jobId: string;
      message: string;
    };

export interface WhoisResult {
  ok: boolean;
  query: string;
  resolvedIp?: string;
  whoisServer?: string;
  rir?: string;
  asn?: string;
  isp?: string;
  org?: string;
  netname?: string;
  cidr?: string;
  country?: string;
  countryCode?: string;
  region?: string;
  city?: string;
  reverseDns?: string;
  abuseEmail?: string;
  created?: string;
  updated?: string;
  proxy?: boolean;
  hosting?: boolean;
  mobile?: boolean;
  rawText: string;
  elapsedMs: number;
  error?: string;
}

export interface DnsblCheckRow {
  name: string;
  zone: string;
  category: 'spam' | 'exploit' | 'proxy' | 'tor' | 'policy';
  /** Origen/alcance de la lista, p. ej. 'LATAM', 'EU', 'US', 'Global'. */
  region?: string;
  status: 'clean' | 'listed' | 'policy-listed' | 'blocked-resolver' | 'error';
  returnCode?: string;
  reason?: string;
  ms: number;
}

export type ProviderCategory = 'mail' | 'streaming' | 'banking' | 'other';
export type ProviderVerdict = 'ok' | 'review' | 'likely-blocked' | 'unknown';

/** Evaluación de una IP frente a un proveedor internacional (correo, streaming, bancos...). */
export interface ProviderCheckRow {
  id: string;
  name: string;
  category: ProviderCategory;
  /** Alcance geográfico del servicio: 'Global', 'US', 'EU', etc. */
  region: string;
  verdict: ProviderVerdict;
  /** Riesgo estimado de bloqueo 0-100. */
  riskScore: number;
  /** Motivos legibles (ya traducidos al idioma de la app). */
  reasons: string[];
  /** 'dnsbl' = consulta real a listas; 'heuristic' = estimación por señales públicas; 'combined' = ambas. */
  method: 'dnsbl' | 'heuristic' | 'combined';
  /** Página oficial de consulta/desbloqueo del proveedor (si existe). */
  checkUrl?: string;
}

export interface IpReputationResult {
  ok: boolean;
  query: string;
  ip: string;
  isPrivateOrSpecial?: boolean;
  specialReason?: string;
  verdict: 'clean' | 'warning' | 'listed';
  riskScore: number; // 0-100
  listedCount: number;
  policyListedCount: number;
  checkedCount: number;
  isp?: string;
  org?: string;
  asn?: string;
  country?: string;
  countryCode?: string;
  city?: string;
  reverseDns?: string;
  flags: {
    proxy: boolean;
    hosting: boolean;
    mobile: boolean;
    tor: boolean;
    stopForumSpam: boolean;
    sfsFrequency?: number;
    sfsConfidence?: number;
    sfsLastSeen?: string;
  };
  blacklists: DnsblCheckRow[];
  /** Evaluación por proveedor internacional (correo, streaming, bancos). */
  providers?: ProviderCheckRow[];
  elapsedMs: number;
  error?: string;
}

export interface MacVendorRow {
  input: string;
  valid: boolean;
  macColon: string;
  macDash: string;
  macCisco: string;
  macBare: string;
  oui: string;
  vendor: string;
  country?: string;
  address?: string;
  blockType?: string;
  isMulticast: boolean;
  isLocalAdmin: boolean;
  ipv6LinkLocal?: string;
  source: 'local' | 'ieee-api' | 'laa' | 'unknown';
  error?: string;
}

export interface MacVendorLookupResult {
  ok: boolean;
  rows: MacVendorRow[];
  elapsedMs: number;
  error?: string;
}

export interface MacVendorPrefixItem {
  oui: string;
  vendor: string;
}

export interface SpeedtestResultData {
  provider?: 'speedtest' | 'nperf' | 'fast' | 'generic';
  providerLabel?: string;
  id: string;
  resultUrl: string;
  apiUrl: string;
  dateUnix: number;
  dateIso: string;
  downloadKbps: number;
  downloadMbps: number;
  uploadKbps: number;
  uploadMbps: number;
  latencyMs: number | null;
  idleLatencyMs: number | null;
  downloadLatencyMs: number | null;
  uploadLatencyMs: number | null;
  ispName: string;
  displayProviderName: string;
  serverName: string;
  sponsorName: string;
  sponsorUrl?: string | null;
  connectionIcon: string;
  connectionMode: string;
  additionalServers?: string[];
  rawJson: Record<string, unknown>;
}

export interface SpeedtestLookupResult {
  ok: boolean;
  data?: SpeedtestResultData;
  elapsedMs: number;
  error?: string;
}

export interface CompanionStatus {
  enabled: boolean;
  character: CompanionCharacterId;
  model: string;
  hasApiKey: boolean;
  apiKeyHint?: string;
}

export interface CompanionMessage {
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  withScreen?: boolean;
  mood?: CompanionMood;
}

export interface CompanionAskRequest {
  prompt?: string;
  includeScreen: boolean;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}

export interface GeminiModelOption {
  id: string;
  displayName: string;
  description?: string;
}

export interface CompanionListModelsResult {
  ok: boolean;
  models: GeminiModelOption[];
  recommendedModel?: string;
  error?: string;
}

export interface CompanionAskResponse {
  ok: boolean;
  text?: string;
  mood?: CompanionMood;
  usedModel?: string;
  screenContextLabel?: string;
  error?: string;
  needsApiKey?: boolean;
}

export type FeedbackCategory = 'bug' | 'suggestion' | 'improvement' | 'other';
export type FeedbackStatus = 'new' | 'read' | 'in_progress' | 'resolved' | 'archived';

export interface FeedbackItem {
  id: string;
  createdAt: number;
  category: FeedbackCategory;
  author: string;
  machine: string;
  appVersion: string;
  message: string;
  status: FeedbackStatus;
  adminNote?: string;
  updatedAt: number;
}

export interface MyFeedbackSubmission {
  id: string;
  createdAt: number;
  category: FeedbackCategory;
  author: string;
  appVersion: string;
  message: string;
  status: FeedbackStatus;
  updatedAt: number;
}

export interface FeedbackSubmitRequest {
  category: FeedbackCategory;
  author?: string;
  message: string;
}

export interface FeedbackAdminConfigRequest {
  endpointUrl?: string;
  adminToken: string;
}

export interface FeedbackUpdateRequest {
  id: string;
  status?: FeedbackStatus;
  adminNote?: string;
}

export interface FeedbackState {
  configured: boolean;
  hasDefaultEndpoint: boolean;
  adminEnabled: boolean;
  endpointUrl?: string;
  defaultAuthor: string;
  appVersion: string;
  unreadCount: number;
  syncing: boolean;
  lastSyncAt?: number;
  lastError?: string;
  items: FeedbackItem[];
  mySubmissions: MyFeedbackSubmission[];
}

export interface ElectronAPI {
  // Config & bootstrap
  getConfig: () => Promise<AppConfig>;
  saveConfig: (partial: Partial<AppConfig>) => Promise<AppConfig>;
  resetDefaults: () => Promise<AppConfig>;
  autoDetectTools: () => Promise<LocalToolItem[]>;
  detectWhatsAppTool: () => Promise<{ ok: boolean; path?: string; source?: string }>;
  toolsShowPopupMenu: (x: number, y: number) => Promise<void>;
  pickExecutable: () => Promise<string | null>;
  /** Elige el directorio de instalación de una app (p. ej. The Dude) y devuelve la ruta del .exe encontrado. */
  pickToolDirectory: (kind?: LocalToolKind) => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;

  // Web views, sub-tabs, quick web tabs & navigation
  getWebStates: () => Promise<Record<string, WebRuntimeState>>;
  getQuickWebs: () => Promise<WebAppItem[]>;
  getSubTabs: () => Promise<SubTabsSnapshot>;
  openSubTab: (parentWebId: string, url?: string) => Promise<SubTabItem | null>;
  selectSubTab: (parentWebId: string, tabId: string) => Promise<void>;
  closeSubTab: (parentWebId: string, tabId: string) => Promise<void>;
  openQuickWeb: (address: string, protocol?: 'http' | 'https') => Promise<WebAppItem>;
  closeQuickWeb: (webId: string) => Promise<void>;
  pinQuickWeb: (webId: string) => Promise<void>;
  clearWebNotifications: (webId: string) => void;
  updateLayout: (layout: ViewportLayout) => void;
  activateItem: (itemId: string, pane?: 'left' | 'right') => Promise<void>;
  setFocusedPane: (pane: 'left' | 'right') => void;
  setSplitState: (enabled: boolean, rightItemId?: string | null) => Promise<void>;
  webAction: (
    webId: string,
    action: 'back' | 'forward' | 'reload' | 'hard-reload' | 'stop' | 'home' | 'hibernate' | 'open-external' | 'devtools' | 'trust-cert' | 'toggle-mute' | 'copy-url',
  ) => Promise<void>;
  navigateWeb: (webId: string, rawUrlOrQuery: string) => Promise<void>;
  clearWebCache: () => Promise<{ ok: boolean; sessionsCleared: number }>;
  hibernateInactiveWebs: () => Promise<{ count: number }>;
  reloadAllWebs: () => Promise<{ count: number }>;
  getSystemStats: () => Promise<{ memoryMb: number; activeViews: number; uptimeSec: number }>;
  getDataPaths: () => Promise<AppDataPathsInfo>;
  readClipboardText: () => Promise<string>;
  setWebZoom: (webId: string, action: 'in' | 'out' | 'reset') => Promise<number>;
  findInWeb: (webId: string, text: string, options?: { forward?: boolean; findNext?: boolean }) => void;
  stopFindInWeb: (webId: string) => void;

  // Embedded local tools (.exe)
  getEmbeddedSessions: () => Promise<EmbeddedSession[]>;
  launchTool: (req: LaunchToolRequest) => Promise<LaunchToolResult>;
  detachEmbeddedSession: (sessionId: string) => Promise<void>;
  closeEmbeddedSession: (sessionId: string) => Promise<void>;
  focusEmbeddedSession: (sessionId: string) => void;

  // Native Google Hub (Official APIs via OAuth 2.0 Loopback + PKCE, Testing mode)
  googleApiGetStatus: () => Promise<GoogleOAuthStatus>;
  googleApiSaveCredentials: (clientId: string, clientSecret?: string) => Promise<GoogleApiResult<GoogleOAuthStatus>>;
  googleApiImportCredentialsJson: () => Promise<GoogleApiResult<GoogleOAuthStatus>>;
  googleApiClearCredentials: () => Promise<GoogleOAuthStatus>;
  googleApiConnect: () => Promise<GoogleApiResult<GoogleOAuthStatus>>;
  googleApiDisconnect: () => Promise<GoogleOAuthStatus>;
  googleApiGmailList: (opts?: { query?: string; label?: string; maxResults?: number }) => Promise<GoogleApiResult<GoogleMailSummary[]>>;
  googleApiGmailGet: (messageId: string) => Promise<GoogleApiResult<GoogleMailDetail>>;
  googleApiGmailSend: (req: GoogleMailSendRequest) => Promise<GoogleApiResult<{ id: string }>>;
  googleApiGmailMarkRead: (messageId: string, unread: boolean) => Promise<GoogleApiResult<void>>;
  googleApiGmailTrash: (messageId: string) => Promise<GoogleApiResult<void>>;
  googleApiDriveList: (opts?: { folderId?: string; query?: string; filter?: 'all' | 'folders' | 'sheets' | 'recent' | 'starred' }) => Promise<GoogleApiResult<GoogleDriveFile[]>>;
  googleApiDriveDownload: (fileId: string, fileName: string, mimeType: string) => Promise<GoogleApiResult<{ filePath: string }>>;
  googleApiCalendarList: (days?: number) => Promise<GoogleApiResult<GoogleCalendarEvent[]>>;
  googleApiCalendarCreate: (req: GoogleCalendarCreateRequest) => Promise<GoogleApiResult<GoogleCalendarEvent>>;
  googleApiCalendarDelete: (eventId: string) => Promise<GoogleApiResult<void>>;
  googleApiSheetsList: (query?: string) => Promise<GoogleApiResult<GoogleDriveFile[]>>;
  googleApiSheetsRead: (spreadsheetId: string, sheetTitle?: string) => Promise<GoogleApiResult<GoogleSheetData>>;
  googleApiSheetsUpdateCell: (spreadsheetId: string, sheetTitle: string, rowIndex: number, colIndex: number, value: string) => Promise<GoogleApiResult<void>>;
  googleApiSheetsAppendRow: (spreadsheetId: string, sheetTitle: string, values: string[]) => Promise<GoogleApiResult<void>>;
  googleApiSheetsCreate: (title: string) => Promise<GoogleApiResult<{ spreadsheetId: string; title: string; spreadsheetUrl?: string }>>;
  onGoogleApiStatusUpdated: (cb: (status: GoogleOAuthStatus) => void) => () => void;

  // Google Workspace (real embedded Edge/Brave/Chrome) & Encrypted Password Vault
  getGoogleBrowserInfo: () => Promise<GoogleBrowserInfo>;
  openGoogleWorkspace: (req?: GoogleWorkspaceOpenRequest) => Promise<GoogleWorkspaceOpenResult>;
  openNativeOutlook: (pane?: 'left' | 'right', external?: boolean) => Promise<LaunchToolResult>;
  localDriveGetInfo: () => Promise<LocalDriveRootInfo>;
  localDriveList: (dirPath?: string) => Promise<{ ok: boolean; currentPath: string; entries: LocalDriveEntry[]; error?: string }>;
  localDriveSearch: (query: string, rootPath?: string) => Promise<{ ok: boolean; entries: LocalDriveEntry[]; error?: string }>;
  localDrivePickRoot: () => Promise<{ ok: boolean; path?: string; canceled?: boolean }>;
  localDriveLaunchApp: () => Promise<{ ok: boolean; error?: string }>;
  closeAllGoogleWorkspace: () => Promise<void>;
  openGoogleSignIn: () => Promise<GoogleWorkspaceOpenResult>;
  openGooglePasswordsExport: () => Promise<void>;
  vaultList: () => Promise<VaultEntrySummary[]>;
  vaultFindForUrl: (url: string) => Promise<VaultEntrySummary[]>;
  vaultSave: (entry: VaultEntryInput) => Promise<VaultEntrySummary[]>;
  vaultDelete: (id: string) => Promise<VaultEntrySummary[]>;
  vaultImportGoogleCsv: () => Promise<VaultImportResult>;
  vaultAutofillWeb: (webId: string, entryId: string) => Promise<VaultAutofillResult>;
  vaultAutofillActive: (entryId: string) => Promise<VaultAutofillResult>;
  vaultCopyUsername: (entryId: string) => Promise<boolean>;
  vaultCopyPassword: (entryId: string) => Promise<boolean>;
  vaultGetActiveContext: () => Promise<VaultActiveContext>;
  vaultPopupToggle: (anchor: VaultPopupAnchor) => void;
  vaultPopupClose: () => void;
  vaultPopupOpenSettings: () => void;

  // Independent Custom Profiles Vault (Top-bar quick passwords, separate from CSV URL vault)
  customVaultList: () => Promise<CustomProfileSummary[]>;
  customVaultSave: (entry: CustomProfileInput) => Promise<CustomProfileSummary[]>;
  customVaultDelete: (id: string) => Promise<CustomProfileSummary[]>;
  customVaultAutofillActive: (entryId: string) => Promise<VaultAutofillResult>;
  customVaultCopyUsername: (entryId: string) => Promise<boolean>;
  customVaultCopyPassword: (entryId: string) => Promise<boolean>;

  // Multi-Screen / Multi-Window Workspace Splitting
  multiGetState: () => Promise<MultiScreenSnapshot>;
  multiBootstrap: () => Promise<SecondaryBootstrapPayload>;
  multiOpenItemInNewWindow: (
    itemId: string,
    opts?: { displayId?: number; targetWindowId?: string },
  ) => Promise<{ ok: boolean; windowId?: string }>;
  multiMoveItemToWindow: (itemId: string, targetWindowId: string, pane?: 'left' | 'right') => Promise<void>;
  multiDockItemToMain: (itemId: string) => Promise<void>;
  multiCloseWindow: (windowId: string) => Promise<void>;
  multiFocusWindow: (windowId: string) => void;
  multiMoveWindowToDisplay: (windowId: string, displayId: number, maximize?: boolean) => Promise<void>;
  multiApplyPreset: (
    preset: MultiScreenPreset,
    secondaryItemId?: string,
    thirdItemId?: string,
  ) => Promise<MultiScreenSnapshot>;
  multiUpdateWindowLayout: (windowId: string, layout: ViewportLayout) => void;
  multiSetWindowActive: (windowId: string, itemId: string, pane?: 'left' | 'right') => Promise<void>;
  multiSetWindowSplit: (windowId: string, enabled: boolean, rightItemId?: string | null) => Promise<void>;
  multiSetWindowFocusedPane: (windowId: string, pane: 'left' | 'right') => void;
  multiSetWindowSplitRatio: (windowId: string, ratio: number) => void;
  multiWindowMinimize: (windowId: string) => void;
  multiWindowToggleMaximize: (windowId: string) => void;

  // Network Tools (Ping, Tracert, IP Scan, Port Scan, DNS, Whois, Blacklist, MAC Vendor)
  netGetInterfaces: () => Promise<LocalNetInterface[]>;
  netStartPing: (req: PingRequest) => Promise<{ ok: boolean; jobId?: string; error?: string }>;
  netStartTracert: (req: TracertRequest) => Promise<{ ok: boolean; jobId?: string; error?: string }>;
  netStartIpScan: (req: IpScanRequest) => Promise<{ ok: boolean; jobId?: string; error?: string }>;
  netStartPortScan: (req: PortScanRequest) => Promise<{ ok: boolean; jobId?: string; error?: string }>;
  netStopJob: (jobId: string) => Promise<void>;
  netDnsLookup: (req: DnsLookupRequest) => Promise<DnsLookupResult>;
  netWhoisLookup: (target: string) => Promise<WhoisResult>;
  netGetPublicIp: () => Promise<{ ok: boolean; ip?: string; error?: string }>;
  netIpReputation: (target: string) => Promise<IpReputationResult>;
  netMacLookup: (rawInput: string) => Promise<MacVendorLookupResult>;
  netMacSearchVendor: (query: string) => Promise<MacVendorPrefixItem[]>;
  netSpeedtestLookup: (rawIdOrUrl: string) => Promise<SpeedtestLookupResult>;
  netExportCsv: (defaultFileName: string, content: string) => Promise<{ ok: boolean; filePath?: string }>;

  // AI Companion (Clippy + Google Gemini API)
  companionGetStatus: () => Promise<CompanionStatus>;
  companionSaveApiKey: (apiKey: string) => Promise<CompanionStatus>;
  companionClearApiKey: () => Promise<CompanionStatus>;
  companionListModels: () => Promise<CompanionListModelsResult>;
  companionTestApi: (model?: string) => Promise<{ ok: boolean; usedModel?: string; message?: string; error?: string }>;
  companionAsk: (req: CompanionAskRequest) => Promise<CompanionAskResponse>;
  companionSetExpanded: (expanded: boolean) => void;
  companionDragBy: (dx: number, dy: number) => void;
  companionOpenExternal: (url: string) => Promise<void>;
  companionOpenSettings: () => void;

  // Shell helpers
  openPath: (targetPath: string) => Promise<void>;
  showItemInFolder: (targetPath: string) => Promise<void>;

  // Auto-updater via Google Drive
  updaterGetState: () => Promise<AppUpdateState>;
  updaterCheck: (manual?: boolean) => Promise<AppUpdateState>;
  updaterDownload: () => Promise<{ ok: boolean; error?: string }>;
  updaterInstallAndRestart: () => Promise<{ ok: boolean; error?: string }>;
  onUpdateStateChanged: (cb: (state: AppUpdateState) => void) => () => void;

  // Private Feedback Center (Google Apps Script + Google Sheets + local Admin Mode)
  feedbackGetState: () => Promise<FeedbackState>;
  feedbackSubmit: (req: FeedbackSubmitRequest) => Promise<{ ok: boolean; id?: string; error?: string }>;
  feedbackRefreshMySubmissions: () => Promise<FeedbackState>;
  feedbackSetLiveMode: (active: boolean) => void;
  feedbackAdminConfigure: (req: FeedbackAdminConfigRequest) => Promise<{ ok: boolean; state?: FeedbackState; error?: string }>;
  feedbackAdminDisable: () => Promise<FeedbackState>;
  feedbackAdminSync: (manual?: boolean) => Promise<{ ok: boolean; state: FeedbackState; error?: string }>;
  feedbackAdminUpdate: (req: FeedbackUpdateRequest) => Promise<{ ok: boolean; state?: FeedbackState; error?: string }>;
  feedbackAdminDelete: (id: string) => Promise<{ ok: boolean; state?: FeedbackState; error?: string }>;
  onFeedbackStateChanged: (cb: (state: FeedbackState) => void) => () => void;

  // NetMon Monitorización panel + floating popup (no backdrop hiding)
  netmonGetState: () => Promise<NetMonMonitorState>;
  netmonRefreshNow: () => Promise<NetMonMonitorState>;
  netmonProbeDevice: (url: string) => Promise<NetMonDeviceSnapshot>;
  onNetmonStateUpdated: (cb: (state: NetMonMonitorState) => void) => () => void;
  netmonPopupToggle: () => Promise<boolean>;
  netmonPopupClose: () => void;
  netmonPopupOpenSettings: () => void;
  netmonPopupOpenUrl: (url: string) => void;
  onNetmonPopupStateChange: (cb: (open: boolean) => void) => () => void;
  onNetmonOpenSettings: (cb: () => void) => () => void;
  onNetmonOpenUrl: (cb: (url: string) => void) => () => void;

  // Personal local Reminders floating popup (bottom-right, per-user only)
  remindersPopupToggle: () => Promise<boolean>;
  remindersPopupOpen: () => Promise<boolean>;
  remindersPopupClose: () => void;
  remindersPopupSetPinned: (pinned: boolean) => void;
  onRemindersPopupStateChange: (cb: (open: boolean) => void) => () => void;
  onReminderDue: (cb: (reminder: ReminderItem) => void) => () => void;

  // Window controls
  windowMinimize: () => void;
  windowToggleMaximize: () => void;
  windowClose: () => void;
  isWindowMaximized: () => Promise<boolean>;

  // Subscriptions
  onWebStateUpdated: (cb: (state: WebRuntimeState) => void) => () => void;
  onWebStateRemoved: (cb: (webId: string) => void) => () => void;
  onQuickWebsUpdated: (cb: (webs: WebAppItem[]) => void) => () => void;
  onSubTabsUpdated: (cb: (snapshot: SubTabsSnapshot) => void) => () => void;
  onEmbeddedSessionsUpdated: (cb: (sessions: EmbeddedSession[]) => void) => () => void;
  onWebNotification: (cb: (ev: WebNotificationEvent) => void) => () => void;
  onConfigUpdated: (cb: (config: AppConfig) => void) => () => void;
  onWindowMaximizedChange: (cb: (maximized: boolean) => void) => () => void;
  onToast: (cb: (toast: AppToastEvent) => void) => () => void;
  onFindResult: (cb: (result: FindResultEvent) => void) => () => void;
  onShortcut: (cb: (action: string) => void) => () => void;
  onNetEvent: (cb: (ev: NetToolsEvent) => void) => () => void;
  onVaultUpdated: (cb: (entries: VaultEntrySummary[]) => void) => () => void;
  onCustomVaultUpdated: (cb: (entries: CustomProfileSummary[]) => void) => () => void;
  onVaultPopupStateChange: (cb: (open: boolean) => void) => () => void;
  onCredentialSavePrompt: (cb: (ev: CredentialSavePromptEvent) => void) => () => void;
  onMultiScreenUpdated: (cb: (snapshot: MultiScreenSnapshot) => void) => () => void;
}
