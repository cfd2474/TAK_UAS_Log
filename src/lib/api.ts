/**
 * Server API client: every function is a REST call to the backend.
 */

import type {
  AdsbSummaryPage, Authority, CrewMember, Defect, DefectDetails, DefectUpdate, DetailPage, Dismissal, DroneUsage, Equipment, EquipmentDetails, EquipmentType, Flight, FlightDataResponse, FlightHealth, FlightTag, FlightWeather, ImportResult, MaintenanceLog, Mission, NewDefect, NewDismissal, NewEquipment, NewMaintenanceLog, OverviewStats,
  Pilot,
  PilotDetails,
  PilotEdit,
  ImportRow,
  PilotListEntry,
  Risk,
  RiskEntry,
} from '@/types';

// Base URL for API calls (relative in production, configurable in dev)
const API_BASE = import.meta.env.VITE_API_URL || '/api';
const DEFAULT_ALLOWED_LOG_EXTENSIONS = ['txt', 'csv', 'log', 'tsv'];

// ============================================================================
// Fetch helpers
// ============================================================================

// ============================================================================
// Session-expired callback (avoids circular import with the store)
// ============================================================================

let _onSessionExpired: (() => void) | null = null;

/** Register a callback invoked when a 401 indicates the session is stale. */
export function onSessionExpired(cb: () => void): void {
  _onSessionExpired = cb;
}

const fleetListeners = new Set<() => void>();

/** Call `listener` after equipment, defects, pilots or dismissed alerts were changed here. Returns how to stop. */
export function onFleetChanged(listener: () => void): () => void {
  fleetListeners.add(listener);
  return () => { fleetListeners.delete(listener); };
}

export function notifyFleetChanged(): void {
  fleetListeners.forEach((listener) => listener());
}

/**
 * Read a profile-related key, preferring the tab-scoped sessionStorage
 * (so each tab can be on a different profile) and falling back to
 * localStorage (so a freshly-opened tab inherits the last-used profile).
 */
export function getProfileKey(key: string): string | null {
  if (typeof sessionStorage !== 'undefined') {
    const v = sessionStorage.getItem(key);
    if (v !== null) return v;
  }
  if (typeof localStorage !== 'undefined') {
    const v = localStorage.getItem(key);
    // Seed sessionStorage so subsequent reads stay tab-local
    if (v !== null && typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(key, v);
    }
    return v;
  }
  return null;
}

/** Write a profile-related key to both storages (tab-scope + persistence). */
export function setProfileKey(key: string, value: string): void {
  if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, value);
  if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
}

/** Remove a profile-related key from both storages. */
export function removeProfileKey(key: string): void {
  if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key);
  if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
}

/**
 * Build the per-request headers that identify the caller's active profile.
 * Every request includes `X-Profile` so the server can route
 * the request to the correct database — enabling independent multi-tab usage.
 * When a session token is available (password-protected profile), it is
 * sent via `X-Session` so the server can authenticate the request.
 */
function profileHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  headers['X-Profile'] = getProfileKey('activeProfile') || 'default';
  const session = getProfileKey('profileSession');
  if (session) {
    headers['X-Session'] = session;
  }
  return headers;
}

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const { headers: optionHeaders, ...restOptions } = options || {};
  const response = await fetch(`${API_BASE}${url}`, {
    headers: { 'Content-Type': 'application/json', ...profileHeaders(), ...optionHeaders },
    ...restOptions,
  });
  if (!response.ok) {
    const body = await response.text();
    let errorMsg: string;
    try {
      const parsed = JSON.parse(body);
      errorMsg = parsed.error || body;
    } catch {
      errorMsg = body;
    }
    // On 401 the session token is expired or invalid — clear it and
    // notify the store so the login overlay is shown.
    if (response.status === 401) {
      removeProfileKey('profileSession');
      _onSessionExpired?.();
    }
    throw new Error(errorMsg);
  }
  if ((options?.method ?? 'GET') !== 'GET' && /^\/(equipment|defects|pilots|alert_dismissals)\b/.test(url)) {
    notifyFleetChanged();
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

// ============================================================================
// API Functions
// ============================================================================

export async function getFlights(): Promise<Flight[]> {
  return fetchJson<Flight[]>('/flights');
}

export async function getOverviewStats(): Promise<OverviewStats> {
  return fetchJson<OverviewStats>('/overview');
}

export async function getMaintenanceLogs(): Promise<MaintenanceLog[]> {
  return fetchJson<MaintenanceLog[]>('/maintenance_logs');
}

export async function addMaintenanceLog(entry: NewMaintenanceLog): Promise<MaintenanceLog> {
  return fetchJson<MaintenanceLog>('/maintenance_logs', {
    method: 'POST',
    body: JSON.stringify(entry),
  });
}

export async function getBatteryFullCapacityHistory(
  batterySerial: string,
): Promise<[number, string, number][]> {
  const params = new URLSearchParams({ battery_serial: batterySerial });
  return fetchJson<[number, string, number][]>(`/battery_capacity_history?${params}`);
}

export async function getFlightData(
  flightId: number,
  maxPoints?: number,
  signal?: AbortSignal,
): Promise<FlightDataResponse> {
  const params = new URLSearchParams({ flight_id: String(flightId) });
  if (maxPoints != null) params.set('max_points', String(maxPoints));
  return fetchJson<FlightDataResponse>(`/flight_data?${params}`, { signal });
}

interface FlightDetailPageOptions {
  slot?: number;
  offset?: number;
  limit?: number;
  startMs?: number;
  endMs?: number;
  aircraft?: string;
  sort?: string;
  signal?: AbortSignal;
}

export function getAdsbSummaryPage(flightId: number, options: FlightDetailPageOptions): Promise<AdsbSummaryPage> {
  return fetchFlightDetailPage(flightId, 'adsb_summary', options);
}

export function getFlightDetailPage(flightId: number, kind: string, options: FlightDetailPageOptions = {}): Promise<DetailPage> {
  return fetchFlightDetailPage(flightId, kind, options);
}

async function fetchFlightDetailPage<T>(flightId: number, kind: string, options: FlightDetailPageOptions): Promise<T> {
  const params = new URLSearchParams({ flight_id: String(flightId), kind });
  for (const [key, value] of Object.entries({slot: options.slot, offset: options.offset, limit: options.limit, start_ms: options.startMs, end_ms: options.endMs, aircraft: options.aircraft, sort: options.sort})) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return fetchJson(`/flight_detail_page?${params}`, { signal: options.signal });
}

/** Import a flight log: uploads the file via multipart/form-data. */
export async function importLog(
  file: File,
): Promise<ImportResult> {
  const formData = new FormData();
  formData.append('file', file, file.name);
  const response = await fetch(`${API_BASE}/import`, {
    method: 'POST',
    body: formData,
    headers: profileHeaders(),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(body);
  }
  return response.json();
}

/**
 * Create a manual flight entry without a log file.
 * Used for flights that don't have telemetry data available.
 */
export interface CreateManualFlightParams {
  flightTitle?: string; // Optional custom display name
  aircraftName: string;
  droneSerial: string;
  batterySerial: string;
  startTime: string; // ISO 8601 format
  durationSecs: number;
  totalDistance?: number; // in meters
  maxAltitude?: number; // in meters
  homeLat: number;
  homeLon: number;
  notes?: string;
  pilot?: PilotDetails;
}

export async function createManualFlight(
  params: CreateManualFlightParams,
): Promise<ImportResult> {
  return fetchJson<ImportResult>('/manual_flight', {
    method: 'POST',
    body: JSON.stringify({
      flight_title: params.flightTitle ?? null,
      aircraft_name: params.aircraftName,
      drone_serial: params.droneSerial,
      battery_serial: params.batterySerial,
      start_time: params.startTime,
      duration_secs: params.durationSecs,
      total_distance: params.totalDistance ?? null,
      max_altitude: params.maxAltitude ?? null,
      home_lat: params.homeLat,
      home_lon: params.homeLon,
      notes: params.notes ?? null,
      pilot: params.pilot ?? null,
    }),
  });
}

/**
 * Get all allowed import extensions: built-in ones plus the server's
 * parsers.json mappings, or fixed defaults when the server does not answer.
 */
export async function getAllowedLogExtensions(): Promise<string[]> {
  try {
    const result = await fetchJson<{ extensions: string[] }>('/allowed_log_extensions');
    if (Array.isArray(result.extensions) && result.extensions.length > 0) {
      return result.extensions;
    }
  } catch {
    // Fall back to defaults when endpoint is unavailable.
  }
  return DEFAULT_ALLOWED_LOG_EXTENSIONS;
}

export async function deleteFlight(flightId: number): Promise<boolean> {
  return fetchJson<boolean>(`/flights/delete?flight_id=${flightId}`, {
    method: 'DELETE',
  });
}

export async function deleteAllFlights(): Promise<boolean> {
  return fetchJson<boolean>('/flights/delete_all', { method: 'DELETE' });
}

/**
 * Remove duplicate flights from the database.
 * Duplicates are identified by matching (drone_serial, battery_serial, start_time within 60s).
 * Keeps the flight with the most telemetry points.
 * @returns Number of duplicate flights removed
 */
export async function deduplicateFlights(): Promise<number> {
  return fetchJson<number>('/flights/deduplicate', { method: 'POST' });
}

export async function updateFlightName(
  flightId: number,
  displayName: string,
): Promise<boolean> {
  return fetchJson<boolean>('/flights/name', {
    method: 'PUT',
    body: JSON.stringify({ flight_id: flightId, display_name: displayName }),
  });
}

export async function updateFlightNotes(
  flightId: number,
  notes: string | null,
): Promise<boolean> {
  return fetchJson<boolean>('/flights/notes', {
    method: 'PUT',
    body: JSON.stringify({ flight_id: flightId, notes }),
  });
}

export async function listPilots(): Promise<PilotListEntry[]> {
  return fetchJson<PilotListEntry[]>('/pilots');
}

export async function createPilot(pilot: PilotEdit): Promise<Pilot> {
  return fetchJson<Pilot>('/pilots', { method: 'POST', body: JSON.stringify(pilot) });
}

/**
 * Add pilots and complete those already listed; blank fields change nothing.
 * One result per pilot. Nothing is saved if any has a problem, or with `dryRun`.
 */
export async function importPilots(pilots: PilotEdit[], dryRun: boolean): Promise<ImportRow[]> {
  return fetchJson<ImportRow[]>('/pilots/import', { method: 'POST', body: JSON.stringify({ pilots, dryRun }) });
}

/** Correct a pilot. The server shows the change on all their flights. */
export async function updatePilot(id: string, pilot: PilotEdit): Promise<Pilot> {
  return fetchJson<Pilot>(`/pilots/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(pilot) });
}

/** Make one pilot of two records: `remove` goes, and `keep` gets all its flights and these details. */
export async function mergePilots(keep: string, remove: string, pilot: PilotEdit): Promise<Pilot> {
  return fetchJson<Pilot>('/pilots/merge', { method: 'POST', body: JSON.stringify({ keep, remove, pilot }) });
}

/** Delete a pilot who has no flights. */
export async function deletePilot(id: string): Promise<void> {
  await fetchJson(`/pilots/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Replace the crew of a flight. Returns it as the server saved it. */
export async function setCrew(flightId: number, crew: CrewMember[]): Promise<CrewMember[]> {
  const entries = crew.map(({ role, pilot, name }) => ({ role, pilot: pilot?.id ?? null, name }));
  return fetchJson<CrewMember[]>('/flights/crew', {
    method: 'PUT',
    body: JSON.stringify({ flight_id: flightId, crew: entries }),
  });
}

/** Set what a flight was for, or null for nothing. Returns it as the server saved it. */
export async function setMission(flightId: number, mission: Mission | null): Promise<Mission | null> {
  return fetchJson<Mission | null>('/flights/mission', {
    method: 'PUT',
    body: JSON.stringify({ flight_id: flightId, mission }),
  });
}

/** Set the rules a flight was flown under, or null for not set. Returns them as the server saved them. */
export async function setAuthority(flightId: number, authority: Authority | null): Promise<Authority | null> {
  return fetchJson<Authority | null>('/flights/authority', {
    method: 'PUT',
    body: JSON.stringify({ flight_id: flightId, authority }),
  });
}

/** Set or remove a flight's risk assessment. Returns it as saved, with its level. */
export async function setRisk(flightId: number, risk: RiskEntry | null): Promise<Risk | null> {
  return fetchJson<Risk | null>('/flights/risk', {
    method: 'PUT',
    body: JSON.stringify({ flight_id: flightId, risk }),
  });
}

/** Set who flew these flights. `pilot` is a pilot record ID, or null for nobody. */
export async function assignPilot(flightIds: number[], pilot: string | null): Promise<void> {
  await fetchJson('/flights/pilot', {
    method: 'PUT',
    body: JSON.stringify({ flight_ids: flightIds, pilot }),
  });
}

export async function updateFlightColor(
  flightId: number,
  color: string,
): Promise<boolean> {
  return fetchJson<boolean>('/flights/color', {
    method: 'PUT',
    body: JSON.stringify({ flight_id: flightId, color }),
  });
}

export async function hasApiKey(): Promise<boolean> {
  return fetchJson<boolean>('/has_api_key');
}

export async function setApiKey(apiKey: string): Promise<boolean> {
  return fetchJson<boolean>('/set_api_key', {
    method: 'POST',
    body: JSON.stringify({ api_key: apiKey }),
  });
}

export async function removeApiKey(): Promise<boolean> {
  return fetchJson<boolean>('/remove_api_key', {
    method: 'DELETE',
  });
}

export async function getAppDataDir(): Promise<string> {
  return fetchJson<string>('/app_data_dir');
}

export async function getBatteryPairs(): Promise<string[]> {
  return fetchJson<string[]>('/battery_pairs');
}

export async function getAppLogDir(): Promise<string> {
  return fetchJson<string>('/app_log_dir');
}

export async function logSyncEvent(
  level: 'debug' | 'info' | 'warn' | 'error',
  message: string,
  metadata?: Record<string, unknown>
): Promise<boolean> {
  return fetchJson<boolean>('/sync/log_event', {
    method: 'POST',
    body: JSON.stringify({
      level,
      message,
      metadata: metadata ? JSON.stringify(metadata) : null,
    }),
  });
}

// ============================================================================
// Equipment (aircraft, batteries, payloads and controllers)
// ============================================================================

const equipmentPath = (type: EquipmentType, serial: string) => `/equipment/${type}/${encodeURIComponent(serial)}`;

export async function listEquipment(): Promise<Equipment[]> {
  return fetchJson<Equipment[]>('/equipment');
}

/** Add an item that has not flown yet. */
export async function createEquipment(item: NewEquipment): Promise<Equipment> {
  return fetchJson<Equipment>('/equipment', { method: 'POST', body: JSON.stringify(item) });
}

/** Add the items and complete those already listed; blank fields change nothing. All or none are saved. */
export async function importEquipment(items: NewEquipment[], dryRun: boolean): Promise<ImportRow[]> {
  return fetchJson<ImportRow[]>('/equipment/import', { method: 'POST', body: JSON.stringify({ items, dryRun }) });
}

/** Replace what is recorded about an item. */
export async function updateEquipment(type: EquipmentType, serial: string, details: EquipmentDetails): Promise<Equipment> {
  return fetchJson<Equipment>(equipmentPath(type, serial), { method: 'PUT', body: JSON.stringify(details) });
}

/** Battery and aircraft health in one flight, with every battery cell. */
export async function getFlightHealth(flightId: number, signal?: AbortSignal): Promise<FlightHealth> {
  return fetchJson<FlightHealth>(`/flight_health?flight_id=${flightId}`, { signal });
}

/** The airport weather report the server keeps with a flight. */
export async function getFlightWeather(flightId: number): Promise<FlightWeather> {
  return fetchJson<FlightWeather>(`/flight_weather?flight_id=${flightId}`);
}

/** Health of the equipment in every flight, newest first, without the single cells. */
export async function getEquipmentHealth(): Promise<FlightHealth[]> {
  return fetchJson<FlightHealth[]>('/equipment_health');
}

/** Remove an item that has no flights. */
export async function deleteEquipment(type: EquipmentType, serial: string): Promise<void> {
  await fetchJson(equipmentPath(type, serial), { method: 'DELETE' });
}

/** Every defect in the profile with its history, latest occurrence first. */
export async function listDefects(): Promise<Defect[]> {
  return fetchJson<Defect[]>('/defects');
}

export async function createDefect(defect: NewDefect): Promise<Defect> {
  return fetchJson<Defect>('/defects', { method: 'POST', body: JSON.stringify(defect) });
}

/** Correct the title, date or flight. */
export async function correctDefect(id: string, details: DefectDetails): Promise<Defect> {
  return fetchJson<Defect>(`/defects/${id}`, { method: 'PUT', body: JSON.stringify(details) });
}

/** Add to the history. */
export async function updateDefect(id: string, update: DefectUpdate): Promise<Defect> {
  return fetchJson<Defect>(`/defects/${id}/events`, { method: 'POST', body: JSON.stringify(update) });
}

/** Delete a defect and its history. */
export async function deleteDefect(id: string): Promise<void> {
  await fetchJson(`/defects/${id}`, { method: 'DELETE' });
}

/** Dismissed alerts, latest first. */
export async function listDismissals(): Promise<Dismissal[]> {
  return fetchJson<Dismissal[]>('/alert_dismissals');
}

export async function dismissAlert(dismissal: NewDismissal): Promise<Dismissal> {
  return fetchJson<Dismissal>('/alert_dismissals', { method: 'POST', body: JSON.stringify(dismissal) });
}

/** Undo a dismissal, so that its alert counts again. */
export async function undoDismissal(id: string): Promise<void> {
  await fetchJson(`/alert_dismissals/${id}`, { method: 'DELETE' });
}

// ============================================================================
// Equipment Names (Battery/Aircraft custom display names)
// ============================================================================

export interface EquipmentNamesResponse {
  battery_names: Record<string, string>;
  aircraft_names: Record<string, string>;
}

export async function getEquipmentNames(): Promise<EquipmentNamesResponse> {
  return fetchJson<EquipmentNamesResponse>('/equipment_names');
}

export async function setEquipmentName(serial: string, equipmentType: 'battery' | 'aircraft' | 'payload', displayName: string): Promise<boolean> {
  return fetchJson<boolean>('/equipment_names', {
    method: 'POST',
    body: JSON.stringify({ serial, equipment_type: equipmentType, display_name: displayName }),
  });
}

// ============================================================================
// Tag Management
// ============================================================================

export async function addFlightTag(flightId: number, tag: string): Promise<FlightTag[]> {
  return fetchJson<FlightTag[]>('/flights/tags/add', {
    method: 'POST',
    body: JSON.stringify({ flight_id: flightId, tag }),
  });
}

export async function removeFlightTag(flightId: number, tag: string): Promise<FlightTag[]> {
  return fetchJson<FlightTag[]>('/flights/tags/remove', {
    method: 'POST',
    body: JSON.stringify({ flight_id: flightId, tag }),
  });
}

export async function getAllTags(): Promise<string[]> {
  return fetchJson<string[]>('/tags');
}

export async function getSmartTagsEnabled(): Promise<boolean> {
  return fetchJson<boolean>('/settings/smart_tags');
}

export async function setSmartTagsEnabled(enabled: boolean): Promise<boolean> {
  return fetchJson<boolean>('/settings/smart_tags', {
    method: 'POST',
    body: JSON.stringify({ enabled }),
  });
}

interface SettingValueResponse {
  value: string | null;
}

/** Read a profile-scoped setting from the backend database settings table. */
export async function getSettingValue(key: string): Promise<string | null> {
  const params = new URLSearchParams({ key });
  const result = await fetchJson<SettingValueResponse>(`/settings/value?${params.toString()}`);
  return result.value;
}

/** Persist a profile-scoped setting in the backend database settings table. */
export async function setSettingValue(key: string, value: string): Promise<boolean> {
  return fetchJson<boolean>('/settings/value', {
    method: 'POST',
    body: JSON.stringify({ key, value }),
  });
}

export async function regenerateSmartTags(): Promise<string> {
  return fetchJson<string>('/regenerate_smart_tags', {
    method: 'POST',
  });
}

export async function removeAllAutoTags(): Promise<number> {
  return fetchJson<number>('/tags/remove_auto', {
    method: 'POST',
  });
}

export async function regenerateFlightSmartTags(flightId: number, enabledTagTypes?: string[]): Promise<string> {
  return fetchJson<string>(`/regenerate_flight_smart_tags/${flightId}`, {
    method: 'POST',
    body: JSON.stringify({ enabledTagTypes }),
  });
}

// ============================================================================
// Smart Tag Types
// ============================================================================

/** All available smart tag types that can be enabled/disabled */
export const SMART_TAG_TYPES = [
  { id: 'night_flight', label: 'Night Flight', description: 'Flights starting after 7 PM or before 6 AM' },
  { id: 'high_speed', label: 'High Speed', description: 'Max speed exceeds 15 m/s' },
  { id: 'cold_battery', label: 'Cold Battery', description: 'Battery temp below 15°C at start' },
  { id: 'heavy_load', label: 'Heavy Load', description: 'Battery consumption >75% in <20 min' },
  { id: 'low_battery', label: 'Low Battery', description: 'Battery dropped below 15% at landing' },
  { id: 'high_altitude', label: 'High Altitude', description: 'Max height above 120 meters' },
  { id: 'long_distance', label: 'Long Distance', description: 'Max distance from home >1 km' },
  { id: 'long_flight', label: 'Long Flight', description: 'Duration over 25 minutes' },
  { id: 'short_flight', label: 'Short Flight', description: 'Duration under 2 minutes' },
  { id: 'aggressive_flying', label: 'Aggressive Flying', description: 'Average speed over 8 m/s' },
  { id: 'no_gps', label: 'No GPS', description: 'No GPS data available' },
  { id: 'country', label: 'Country', description: 'Country based on takeoff location' },
  { id: 'continent', label: 'Continent', description: 'Continent based on takeoff location' },
] as const;

export type SmartTagTypeId = typeof SMART_TAG_TYPES[number]['id'];

/** Get all enabled smart tag types from localStorage */
export function getEnabledSmartTagTypes(): SmartTagTypeId[] {
  if (typeof localStorage === 'undefined') return SMART_TAG_TYPES.map(t => t.id);
  const stored = localStorage.getItem('enabledSmartTagTypes');
  if (!stored) return SMART_TAG_TYPES.map(t => t.id); // Default: all enabled
  try {
    const parsed = JSON.parse(stored);
    // Validate that all stored values are valid tag type IDs
    const validIds = SMART_TAG_TYPES.map(t => t.id);
    return parsed.filter((id: string) => validIds.includes(id as SmartTagTypeId));
  } catch {
    return SMART_TAG_TYPES.map(t => t.id);
  }
}

/** Set enabled smart tag types in localStorage and sync to backend */
export async function setEnabledSmartTagTypes(types: SmartTagTypeId[]): Promise<void> {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('enabledSmartTagTypes', JSON.stringify(types));
  }
  // Also sync to backend config for import filtering
  try {
    await fetchJson('/settings/enabled_tag_types', {
      method: 'POST',
      body: JSON.stringify({ types }),
    });
  } catch (e) {
    console.warn('Failed to sync enabled tag types to backend:', e);
  }
}

/** Load enabled smart tag types from backend (called on init) */
export async function loadEnabledSmartTagTypes(): Promise<SmartTagTypeId[]> {
  try {
    let types: string[];
    types = await fetchJson<string[]>('/settings/enabled_tag_types');
    // Validate and store in localStorage
    const validIds = SMART_TAG_TYPES.map(t => t.id);
    const validTypes = types.filter((id) => validIds.includes(id as SmartTagTypeId)) as SmartTagTypeId[];
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('enabledSmartTagTypes', JSON.stringify(validTypes));
    }
    return validTypes;
  } catch {
    // If backend doesn't have the setting, use localStorage or default
    return getEnabledSmartTagTypes();
  }
}

export interface AdsbCollectionSettings {
  enabled: boolean;
  managedByEnvironment: boolean;
}

export async function getAdsbCollectionSettings(): Promise<AdsbCollectionSettings> {
  return fetchJson<AdsbCollectionSettings>('/settings/collect_adsb');
}

export async function setAdsbCollectionSettings(enabled: boolean): Promise<AdsbCollectionSettings> {
  return fetchJson<AdsbCollectionSettings>('/settings/collect_adsb', {
    method: 'POST',
    body: JSON.stringify(enabled),
  });
}

// ============================================================================
// File helpers
// ============================================================================

/** Trigger a browser file-open dialog and return selected Files */
export function pickFiles(accept?: string, multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    if (accept) input.accept = accept;
    input.onchange = () => {
      const files = Array.from(input.files || []);
      resolve(files);
    };
    // If user cancels, resolve with empty
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

/** Trigger a browser download for the given content */
export function downloadFile(filename: string, content: string, mimeType = 'text/plain') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Trigger a browser download for a Blob */
export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ============================================================================
// Sync from folder
// ============================================================================

export interface SyncConfig {
  processed: number;
  skipped: number;
  errors: number;
  message: string;
  syncPath: string | null;
  /** Whether automatic scheduled sync is enabled (SYNC_INTERVAL is set on server) */
  autoSync: boolean;
}

export interface SyncFilesResponse {
  files: string[];
  syncPath: string | null;
  message: string;
}

export interface SyncFileResponse {
  success: boolean;
  message: string;
  fileHash: string | null;
}

export interface SyncBlacklistResponse {
  hashes: string[];
}

export interface SyncBlacklistEntry {
  hash: string;
  currentFilename: string | null;
  isPresentInSyncFolder: boolean;
}

export interface SyncBlacklistDetailsResponse {
  entries: SyncBlacklistEntry[];
}

/**
 * Get the sync folder configuration.
 * Returns the configured SYNC_LOGS_PATH if set on the server.
 */
export async function getSyncConfig(): Promise<SyncConfig> {
  return fetchJson<SyncConfig>('/sync/config');
}

/**
 * List files available for sync in the server's SYNC_LOGS_PATH folder.
 * Returns only files that haven't been imported yet (checked by hash).
 */
export async function getSyncFiles(): Promise<SyncFilesResponse> {
  return fetchJson<SyncFilesResponse>('/sync/files');
}

/** Get all persisted sync blacklist hashes for the active profile. */
export async function getSyncBlacklist(): Promise<string[]> {
  const result = await fetchJson<SyncBlacklistResponse>('/sync/blacklist');
  return result.hashes;
}

/**
 * Get blacklist entries with optional sync-folder filename resolution.
 * Existing hash-only endpoints remain unchanged; this is additive.
 */
export async function getSyncBlacklistDetails(): Promise<SyncBlacklistEntry[]> {
  const result = await fetchJson<SyncBlacklistDetailsResponse>('/sync/blacklist/details');
  return result.entries;
}

/** Add a hash to the persisted sync blacklist. */
export async function addToSyncBlacklist(fileHash: string): Promise<boolean> {
  return fetchJson<boolean>('/sync/blacklist', {
    method: 'POST',
    body: JSON.stringify({ fileHash }),
  });
}

/** Remove a hash from the persisted sync blacklist. */
export async function removeFromSyncBlacklist(fileHash: string): Promise<boolean> {
  const params = new URLSearchParams({ file_hash: fileHash });
  return fetchJson<boolean>(`/sync/blacklist?${params}`, { method: 'DELETE' });
}

/** Clear all persisted sync blacklist hashes. */
export async function clearSyncBlacklist(): Promise<boolean> {
  return fetchJson<boolean>('/sync/blacklist/all', { method: 'DELETE' });
}

/**
 * Import a single file from the server's SYNC_LOGS_PATH folder.
 */
export async function syncSingleFile(filename: string): Promise<SyncFileResponse> {
  return fetchJson<SyncFileResponse>('/sync/file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename }),
  });
}

/**
 * Trigger sync from the server's SYNC_LOGS_PATH folder.
 * This imports any new log files from the mounted sync folder.
 */
export async function triggerSync(): Promise<SyncConfig> {
  return fetchJson<SyncConfig>('/sync', { method: 'POST' });
}

// ============================================================================
// Database backup & restore
// ============================================================================

function getBackupFilename(): string {
  const now = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  return `${timestamp}_TAK_UAS_Log.db.backup`;
}

/** Download the database as a compressed backup file. */
export async function backupDatabase(): Promise<void> {
  const response = await fetch(`${API_BASE}/backup`, { headers: profileHeaders() });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(body);
  }
  const blob = await response.blob();
  downloadBlob(getBackupFilename(), blob);
}

/**
 * Upload a backup file to restore flight data.
 * Returns a status message string.
 */
export async function restoreDatabase(file: File): Promise<string> {
  const formData = new FormData();
  formData.append('file', file, file.name);
  const response = await fetch(`${API_BASE}/backup/restore`, {
    method: 'POST',
    body: formData,
    headers: profileHeaders(),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(body);
  }
  return response.json();
}

// ============================================================================
// Profile Management
// ============================================================================

export interface ProfileInfo {
  name: string;
  hasPassword: boolean;
}

export async function listProfiles(): Promise<ProfileInfo[]> {
  return fetchJson<ProfileInfo[]>('/profiles');
}

export async function getActiveProfile(): Promise<string> {
  return fetchJson<string>('/profiles/active');
}

export interface SwitchProfileOptions {
  name: string;
  create?: boolean;
  password?: string;
  new_password?: string;
  master_password?: string;
}

export interface SwitchProfileResponse {
  name: string;
  session: string | null;
}

export async function switchProfile(opts: SwitchProfileOptions): Promise<SwitchProfileResponse> {
  return fetchJson<SwitchProfileResponse>('/profiles/switch', {
    method: 'POST',
    body: JSON.stringify({
      name: opts.name,
      create: !!opts.create,
      password: opts.password || null,
      new_password: opts.new_password || null,
      master_password: opts.master_password || null,
    }),
  });
}

export interface DeleteProfileOptions {
  name: string;
  password?: string;
  master_password?: string;
}

export async function deleteProfile(opts: DeleteProfileOptions): Promise<boolean> {
  return fetchJson<boolean>('/profiles/delete', {
    method: 'POST',
    body: JSON.stringify({
      name: opts.name,
      password: opts.password || null,
      master_password: opts.master_password || null,
    }),
  });
}

// ── Password management ──

export async function setProfilePassword(
  profile: string,
  newPassword: string,
  currentPassword?: string,
): Promise<boolean> {
  const session = getProfileKey('profileSession') || undefined;
  return fetchJson<boolean>('/profiles/set_password', {
    method: 'POST',
    body: JSON.stringify({
      profile,
      new_password: newPassword,
      current_password: currentPassword || null,
      session: session || null,
    }),
  });
}

export async function removeProfilePassword(
  profile: string,
  currentPassword: string,
): Promise<boolean> {
  return fetchJson<boolean>('/profiles/remove_password', {
    method: 'POST',
    body: JSON.stringify({
      profile,
      current_password: currentPassword,
    }),
  });
}

export async function hasMasterPassword(): Promise<boolean> {
  return fetchJson<boolean>('/profiles/has_master_password');
}

// ── Manager overview (opt-in via MANAGER_OVERVIEW) ──

export interface ManagerProfileSummary {
  name: string;
  hasPassword: boolean;
  /** Set when the server could not read this profile's database. */
  error: string | null;
  totalFlights: number;
  totalDurationSecs: number;
  totalDistanceM: number;
  totalPhotos: number;
  totalVideos: number;
  maxAltitudeM: number;
  batteryCount: number;
  firstFlightDate: string | null;
  lastFlightDate: string | null;
  drones: DroneUsage[];
}

/** Whether this server offers the all-profiles manager overview. */
export async function isManagerOverviewEnabled(): Promise<boolean> {
  try {
    return await fetchJson<boolean>('/manager/enabled');
  } catch {
    return false;
  }
}

/** Totals for every profile on the server. Needs the master password. */
export async function getManagerOverview(masterPassword: string): Promise<ManagerProfileSummary[]> {
  return fetchJson<ManagerProfileSummary[]>('/manager/overview', {
    method: 'POST',
    body: JSON.stringify({ master_password: masterPassword }),
  });
}

// Chat stays inside the active profile. Credentials never return.
export async function chatOperation<T>(operation: string, payload: unknown = null): Promise<T> {
  return fetchJson<T>('/chat/operation', { method: 'POST', body: JSON.stringify({ operation, payload }) });
}

export async function cancelChat(requestId: string, headers = profileHeaders()): Promise<void> {
  const response = await fetch(`${API_BASE}/chat/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ request_id: requestId }) });
  if (!response.ok) throw new Error('Unable to stop the response. Check your connection.');
}

export async function streamChat(
  request: import('@/types/chat').ChatRequest,
  onEvent: (event: import('@/types/chat').ChatEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const headers = profileHeaders();
  const stop = () => { void cancelChat(request.request_id, headers).catch(() => {}); };
  signal.addEventListener('abort', stop, { once: true });
  try {
    if (signal.aborted) throw new DOMException('Stopped', 'AbortError');
    const response = await fetch(`${API_BASE}/chat/send`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(request), signal,
    });
    if (!response.ok) {
      if (response.status === 401) { removeProfileKey('profileSession'); _onSessionExpired?.(); }
      throw new Error((await response.json().catch(() => ({}))).error || `Chat request failed (${response.status})`);
    }
    if (!response.body) throw new Error('Streaming is unavailable in this browser.');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let terminal = false;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        if (buffer.length > 2_000_000) throw new Error('Chat event exceeded its size limit.');
        let newline: number;
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline).trimEnd();
          buffer = buffer.slice(newline + 1);
          if (!line.startsWith('data:')) continue;
          const event = JSON.parse(line.slice(5).trim()) as import('@/types/chat').ChatEvent;
          if (event.type === 'completed' || event.type === 'error') terminal = true;
          onEvent(event);
        }
      }
      if (!terminal && !signal.aborted) throw new Error('Connection ended before the response completed. Retry your message.');
    } catch (error) {
      // Parsing/size failures must also stop provider work and release the SSE
      // response; releasing the reader lock alone leaves the request running.
      stop();
      await reader.cancel().catch(() => {});
      throw error;
    } finally { reader.releaseLock(); }
  } finally { signal.removeEventListener('abort', stop); }
}

// MCP grants use application authentication here; agent bearer tokens only work at /mcp.
export interface McpConnection {
  id: string; name: string; profile: string; timezone: string; created_at: string; expires_at: string;
}
export interface McpStatus {
  /** Whether agents may connect to this profile. */
  enabled: boolean;
  /** False when the server's MCP address is set up wrongly; then it cannot be turned on. */
  available: boolean;
  profile: string; endpoint: string | null;
  read_only: boolean; tokens: McpConnection[]; protocol_versions: string[];
}
export async function mcpOperation<T>(profile: string, operation: string, payload: unknown = null): Promise<T> {
  return fetchJson<T>('/mcp/operation', { method: 'POST', body: JSON.stringify({ profile, operation, payload }) });
}
export function absoluteMcpEndpoint(endpoint: string | null): string {
  if (!endpoint) return '';
  return new URL(endpoint, new URL(API_BASE, window.location.href)).href;
}

// Upload keys let a flight controller app push logs.
export interface UploadKey {
  id: string; name: string; profile: string; created_at: string; last_used_at: string | null;
  /** False for keys created before they could be viewed again. */
  viewable: boolean;
}
export interface UploadKeyList { profile: string; keys: UploadKey[]; max_keys: number; }
export async function listUploadKeys(): Promise<UploadKeyList> {
  return fetchJson<UploadKeyList>('/upload-keys');
}
/** The newest published version if it is newer than this server's. */
export async function getNewerVersion(): Promise<string | null> {
  return (await fetchJson<{ newer: string | null }>('/update')).newer;
}
export async function createUploadKey(profile: string, name: string): Promise<{ key: string; info: Omit<UploadKey, 'viewable'> }> {
  return fetchJson('/upload-keys', { method: 'POST', body: JSON.stringify({ profile, name }) });
}
export async function viewUploadKey(id: string): Promise<string> {
  const { key } = await fetchJson<{ key: string }>(`/upload-keys/${encodeURIComponent(id)}/key`, { cache: 'no-store' });
  return key;
}
export async function revokeUploadKey(id: string): Promise<UploadKeyList> {
  return fetchJson<UploadKeyList>(`/upload-keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
export function uploadEndpoint(): string {
  return new URL('/upload/v1/logs', new URL(API_BASE, window.location.href)).href;
}

/** Process identity for resetting temporary banner dismissal after a server restart. */
export async function getServerInstance(): Promise<string> {
  return fetchJson<string>('/server-instance', { cache: 'no-store' });
}

export interface EquipmentUsage {
  total: number;
  durationSecs: number;
  rows: {
    id: number;
    name: string;
    droneModel: string | null;
    startTime: string | null;
    durationSecs: number | null;
    totalDistance: number | null;
    tags: FlightTag[];
  }[];
}

export async function getEquipmentUsage(serial: string, offset = 0, limit = 50): Promise<EquipmentUsage> {
  return fetchJson<EquipmentUsage>(`/equipment_usage?${new URLSearchParams({ serial, offset: String(offset), limit: String(limit) })}`);
}
