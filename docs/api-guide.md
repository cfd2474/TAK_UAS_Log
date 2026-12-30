# API Reference

This document lists all API endpoints available in the TAK UAS Log server.

---

## Table of Contents

- [Flight Management](#flight-management)
- [Telemetry and Data](#telemetry-and-data)
- [Pilots](#pilots)
- [Tags](#tags)
- [Settings](#settings)
- [Profiles and Authentication](#profiles-and-authentication)
- [Backup and Restore](#backup-and-restore)
- [Sync (Web Mode Only)](#sync-web-mode-only)
- [Equipment](#equipment)
- [Equipment Names](#equipment-names)
- [Utility Endpoints](#utility-endpoints)

---

## Flight Management

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| POST | `/api/import` | Upload and import a flight log file (multipart/form-data). Returns `ImportResult` with success status, flight ID, message, and point count. |
| POST | `/api/manual_flight` | Create a manual flight entry without a log file. Requires aircraft name, serials, coordinates, and duration. Optional `pilot: { name, pilotId, agency }`. |
| GET | `/api/flights` | List all flights in the database. Returns array of `Flight` objects with metadata. |
| DELETE | `/api/flights/delete?flight_id={id}` | Delete a single flight by ID. Removes flight metadata, telemetry, tags, and messages. |
| DELETE | `/api/flights/delete_all` | Delete all flights from the database. Requires confirmation in UI. |
| POST | `/api/flights/deduplicate` | Remove duplicate flights based on drone serial + battery serial + start time. Returns count of removed duplicates. |
| PUT | `/api/flights/name` | Update flight display name. Body: `{ flight_id, display_name }` |
| PUT | `/api/flights/notes` | Update flight notes. Body: `{ flight_id, notes }` |
| PUT | `/api/flights/color` | Update custom color for a flight. Body: `{ flight_id, color }` |

### Note on Exports
File exports (CSV, JSON, GPX, KML, HTML Report) are generated entirely on the frontend (client-side) using `src/lib/exportUtils.ts` and `src/lib/htmlReportBuilder.ts`. There are no dedicated backend API endpoints for exports; the frontend requests data via `GET /api/flight_data` and packages the files locally.

---

## Telemetry and Data

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| GET | `/api/flight_data?flight_id={id}&max_points={n}` | Get flight details with telemetry data. Returns `FlightDataResponse` containing flight metadata, telemetry arrays, track coordinates, and messages. `place` is `{ city, region, country }` of the takeoff point: the nearest town, looked up offline. It is left out if unknown. `max_points` limits downsampling (default ~5000). |
| GET | `/api/overview` | Get aggregate statistics across all flights. Returns `OverviewStats` with totals for flights, distance, time, and max values. |
| GET | `/api/battery_capacity_history?battery_serial={serial}` | Get full-charge capacity history for a specific battery. Returns array of `[flight_id, start_time, max_capacity]` tuples across all flights using that battery. |

### Telemetry Data Structure

The telemetry response includes these arrays (all keyed by index):

| Field | Type | Description |
|-------|------|-------------|
| `time` | `i64[]` | Timestamp in milliseconds since flight start |
| `latitude` | `f64[]` | GPS latitude |
| `longitude` | `f64[]` | GPS longitude |
| `height` | `f64[]` | Height above takeoff (meters) |
| `vpsHeight` | `f64[]` | Visual Positioning System height |
| `altitude` | `f64[]` | Absolute altitude (GPS) |
| `speed` | `f64[]` | Ground speed (m/s) |
| `velocityX/Y/Z` | `f64[]` | Velocity components |
| `battery` | `i32[]` | Battery percentage |
| `batteryVoltage` | `f64[]` | Battery voltage (V) |
| `batteryTemp` | `f64[]` | Battery temperature (°C) |
| `cellVoltages` | `f64[][]` | Per-cell voltages (array per frame) |
| `pitch/roll/yaw` | `f64[]` | Aircraft attitude (degrees) |
| `gimbalPitch/gimbalRoll/gimbalYaw` | `f64[]` | Gimbal attitude (degrees) |
| `rcSignal` | `i32[]` | Remote controller signal strength |
| `rcUplink/rcDownlink` | `i32[]` | Signal quality metrics |
| `satellites` | `i32[]` | GPS satellite count |
| `distanceToHome` | `f64[]` | Distance from takeoff (meters) |
| `isPhoto` | `bool[]` | Photo capture state per frame |
| `isVideo` | `bool[]` | Video recording state per frame |
| `batteryFullCapacity` | `f64[]` | Battery design/full capacity (mAh) |
| `batteryRemainedCapacity` | `f64[]` | Remaining usable capacity (mAh) |

---

## Pilots

Each profile has its own pilot list. A pilot has a name, a pilot ID and an agency. Flights link to a pilot, so correcting a pilot corrects all their flights. Imports add pilots found in a log; see [the CSV format](upload-api.md#pilot) for how pilots are matched.

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| GET | `/api/pilots` | List pilots: `{ id, name, pilotId, agency, credentials, flightCount, crewCount }`. `id` is the record, `pilotId` the pilot's own ID. `credentials` is `{ type, licenseNumber, issuedOn, expiresOn, notes }` with the type `part107`, `coa_cow`, `other` or `null`. No other endpoint returns credentials, but backups contain them. |
| POST | `/api/pilots` | Add a pilot. Body: `{ name, pilotId, agency, credentials }`; a name or a pilot ID is required, `credentials` is optional. `409` if already listed. |
| POST | `/api/pilots/import` | Add or complete up to 1,000 pilots. Body: `{ pilots, dryRun }`, with pilots as for adding. Blank fields leave a listed pilot's details unchanged. Returns one `{ result, reason }` per pilot: `added`, `updated`, `unchanged`, `repeats` (`reason` is the index of the earlier one) or `invalid` (`reason` is a text). Saves nothing with `dryRun: true` or if any pilot is `repeats` or `invalid`. |
| PUT | `/api/pilots/{id}` | Correct a pilot. Same body and errors as adding. Without `credentials`, the current ones stay. |
| DELETE | `/api/pilots/{id}` | Delete a pilot. `409` while they have flights or are in a crew. |
| PUT | `/api/flights/pilot` | Set the pilot of one or more flights. Body: `{ flight_ids, pilot }`, where `pilot` is a record `id` or `null` for nobody. Changes all the flights or none. |
| PUT | `/api/flights/mission` | Set what a flight was for. Body: `{ flight_id, mission }`, where `mission` is `{ type: "incident" }`, `{ type: "training" }`, `{ type: "other", text }` with up to 200 characters, or `null` for none. Returns the mission type as saved. |
| PUT | `/api/flights/authority` | Set the rules a flight was flown under. Body: `{ flight_id, authority }`, where `authority` is `{ type }` with `part107`, `part91`, `coa`, `cow`, `sgi` or `none`, `{ type: "other", text }` with up to 200 characters, or `null` for not set. Returns the flight authority as saved. |
| PUT | `/api/flights/risk` | Set the result of a flight risk assessment (FRAT). Body: `{ flight_id, risk }`, where `risk` is `{ score, notes, approvedBy }` with a whole `score` from 0 to 1000, or `null` for none. Returns it as saved, with `level` and `scoredAt`. The level comes from the setting `frat_limits`, such as `{"medium":20,"high":35}`; it and the time only change with the score. |
| PUT | `/api/flights/crew` | Replace the crew of a flight. Body: `{ flight_id, crew }`, where `crew` is a list of up to 50 `{ role, pilot, name }`. `role` is `visualObserver`, `payloadOperator`, `instructor` or `other`. `pilot` is a record `id`; without it, `name` is required. An empty list removes the crew. Returns the crew as shown with the flight. `400` if someone is listed twice or is the pilot of the flight. |

---

## Tags

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| POST | `/api/flights/tags/add` | Add a manual tag to a flight. Body: `{ flight_id, tag }`. Returns updated tag list. |
| POST | `/api/flights/tags/remove` | Remove a tag from a flight. Body: `{ flight_id, tag }`. Returns updated tag list. |
| GET | `/api/tags` | Get all unique tags across all flights (both auto and manual). |
| POST | `/api/tags/remove_auto` | Remove all auto-generated tags from all flights. Preserves manual tags. |
| POST | `/api/regenerate_smart_tags` | Regenerate auto tags for all flights based on current settings. |
| POST | `/api/regenerate_flight_smart_tags/{id}` | Regenerate auto tags for a single flight. |

### Tag Types

- **Auto tags** (teal): Generated on import based on flight characteristics
  - Night Flight, High Speed, Cold Battery, Heavy Load, Low Battery
  - High Altitude, Long Distance, Long Flight, Short Flight
  - Aggressive Flying, No GPS, M-SDK
  - Location tags: city, country, continent
- **Manual tags** (violet): User-created tags

---

## Settings

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| GET | `/api/settings/smart_tags` | Check if smart tags are enabled. Returns boolean. |
| POST | `/api/settings/smart_tags` | Set smart tags enabled. Body: `{ enabled: boolean }` |
| GET / POST | `/api/settings/collect_adsb` | Read or set ADS-B collection for the active profile. POST accepts a JSON boolean. Both return `enabled` and `managedByEnvironment`. |
| GET | `/api/settings/enabled_tag_types` | Get list of enabled smart tag types. |
| POST | `/api/settings/enabled_tag_types` | Set enabled tag types. Body: `{ types: string[] }` |
| GET | `/api/settings/value?key={key}` | Get a profile-scoped value from the DB `settings` table. Returns `{ value: string \| null }`. |
| POST | `/api/settings/value` | Set a profile-scoped value in the DB `settings` table. Body: `{ key, value }` |
| GET | `/api/has_api_key` | Check if DJI API key is configured. |
| GET | `/api/api_key_type` | Get API key type: "none" or "personal". |
| POST | `/api/set_api_key` | Save DJI API key. Body: `{ api_key: string }` |
| DELETE | `/api/remove_api_key` | Remove the saved API key. |

---

## Profiles and Authentication

All data operations use the active profile. The active profile is determined by the `X-Profile` and `X-Session` headers.

### Profile Management

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| GET | `/api/profiles` | List all profiles. Returns array of `ProfileInfo` objects with `name` and `hasPassword` fields. |
| POST | `/api/profiles/switch` | Create or switch to a profile. Body: `{ name, create?, password?, new_password?, master_password? }`. Returns `{ name, session? }`. |
| DELETE | `/api/profiles/delete?name={name}&password={pw}&master_password={mp}` | Delete a profile. Requires profile password (if set) and master password (if configured). |
| GET | `/api/profiles/active` | Get the name of the currently active profile. |

### Password Management

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| POST | `/api/profiles/set_password` | Set or change profile password. Body: `{ profile, new_password, current_password?, session? }` |
| POST | `/api/profiles/remove_password` | Remove profile password. Body: `{ profile, current_password }` |
| GET | `/api/profiles/has_master_password` | Check if `PROFILE_CREATION_PASS` env var is configured. Returns boolean. |
| GET | `/api/manager/enabled` | Whether the all-profiles overview is available (`MANAGER_OVERVIEW=true` and `PROFILE_CREATION_PASS` set). Returns boolean. |
| POST | `/api/manager/overview` | Flight totals for every profile. Body: `{ master_password }`. Returns 404 when disabled, 403 for a wrong password, 429 during lockout. |

### Profile Security Environment Variables (Web/Docker)

| Variable | Description |
|----------|-------------|
| `PROFILE_CREATION_PASS` | Requires a master password to create/delete profiles. |
| `MANAGER_OVERVIEW` | Set to `true` to enable the read-only all-profiles overview, unlocked with the master password. Needs `PROFILE_CREATION_PASS`. |
| `DEFAULT_PROFILE_PASSWORD` | Optional one-time initializer for the `default` profile password at startup. If `default` already has a password, initialization is skipped and the existing password is preserved. If unset or empty (and no existing password), `default` remains unprotected. |
| `SESSION_TTL_HOURS` | Session lifetime after successful profile authentication. |

### Authentication Flow (Web/Docker)

1. Client sends `X-Profile: <name>` header with every request
2. If the profile is password-protected, the client must first authenticate via `POST /api/profiles/switch` with the correct `password`
3. On success, the server returns a session token in `{ session: "<token>" }`
4. Client stores the token using a hybrid strategy: `sessionStorage` for per-tab isolation, plus `localStorage` as a persistent fallback so sessions survive browser restarts. Each tab reads its own `sessionStorage` first, falling back to `localStorage` for freshly opened tabs.
5. The token is sent as `X-Session: <token>` with all subsequent requests
6. The `ProfileDb` extractor validates the session token and routes the request to the correct profile database
7. Sessions expire after **24 hours** (configurable via `SESSION_TTL_HOURS` env var); a new login is required after expiry
8. On a **401 response** (expired or invalid token), the client automatically clears the stored token and displays the login overlay

### Lockout Policy

- **5 consecutive failed** password attempts lock the profile for **60 seconds**
- During lockout, all authentication attempts are rejected with a `429 Too Many Requests` status

### Response Types

```typescript
interface ProfileInfo {
  name: string;
  hasPassword: boolean;
}

interface SwitchProfileResponse {
  name: string;
  session?: string;  // Present when profile is password-protected
}
```

---

## Backup and Restore

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| GET | `/api/backup` | Download database backup as `.backup` file (gzip-compressed tar of Parquet files). |
| POST | `/api/backup/restore` | Upload and restore a backup file (multipart/form-data). Returns status message. |

### Backup Contents

The backup archive includes:
- `flights.parquet` - Flight metadata
- `telemetry.parquet` - All telemetry data
- `flight_tags.parquet` - Tags (auto and manual)
- `keychains.parquet` - Cached DJI encryption keys
- `flight_messages.parquet` - Flight tips and warnings
- `equipment_names.parquet` - Custom drone/battery names
- `pilots.parquet` - Pilot list
- `flight_crew.parquet` - Crew of each flight
- `flight_mission.parquet` - Mission type of each flight
- `flight_authority.parquet` - Flight authority of each flight
- `flight_risk.parquet` - FRAT score of each flight
- `equipment.parquet` - Model, agency and notes recorded for equipment
- `maintenance_logs.parquet` - Maintenance history
- `defects.parquet`, `defect_events.parquet` - Equipment defects and their history
- `flight_customizations.parquet` - Persistent renamed titles, notes, colors, and manual tags keyed by file hash
- `settings.parquet` - Profile-scoped key-value settings (includes saved filter profiles and app flags)

---

## Sync (Web Mode Only)

These endpoints are only available in Docker/web deployment mode.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/sync/config` | Get sync folder configuration. Returns `{ syncPath: string \| null }` |
| GET | `/api/sync/blacklist` | Get persisted sync blacklist hashes for active profile. |
| POST | `/api/sync/blacklist` | Add hash to sync blacklist. Body: `{ fileHash: string }` |
| DELETE | `/api/sync/blacklist?file_hash=...` | Remove one hash from sync blacklist. |
| DELETE | `/api/sync/blacklist/all` | Clear sync blacklist. |
| GET | `/api/sync/files` | List files in sync folder that haven't been imported yet. |
| POST | `/api/sync/file` | Import a single file from the sync folder. Body: `{ filename: string }` |
| POST | `/api/sync` | Import all pending files from the sync folder. |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `SYNC_LOGS_PATH` | Path to folder containing flight logs to sync |
| `SYNC_INTERVAL` | Cron expression for automatic sync (e.g., `0 0 */8 * * *`) |
| `DEFAULT_PROFILE_PASSWORD` | Optional one-time initializer for the `default` profile password in web/Docker startup; does not overwrite an existing password |

---

## Defects

Problems with equipment and what was done about them.

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| GET | `/api/defects` | List all defects, in the format below. |
| POST | `/api/defects` | Report a defect. Body: `{ type, serial, title, occurredOn, flightId, stage, severity, note, author }`; `flightId`, `note` and `author` are optional. `404` if the equipment or flight is not listed. |
| PUT | `/api/defects/{id}` | Correct a defect. Body: `{ title, occurredOn, flightId }`. |
| POST | `/api/defects/{id}/events` | Add to the history. Body: `{ stage, severity, note, author }`. `400` if nothing changes and there is no note. |
| DELETE | `/api/defects/{id}` | Delete a defect and its history. |

```typescript
{
  id: string;
  type: 'aircraft' | 'battery' | 'payload' | 'controller';
  serial: string;
  title: string;
  occurredOn: string;       // YYYY-MM-DD
  flightId: number | null;  // null without a flight, or while it is deleted
  events: {                 // oldest first; the last one is the current state
    recordedAt: number;     // UTC milliseconds
    stage: 'reported' | 'inRepair' | 'testFlight' | 'closed';
    severity: 'minor' | 'major' | 'grounded';
    note: string;
    author: string;
  }[];
}
```

---

## Dismissed alerts

The web app works out the alerts itself. The server keeps which health findings were dismissed.

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| GET | `/api/alert_dismissals` | List all dismissals, latest first, in the format below. |
| POST | `/api/alert_dismissals` | Dismiss an alert. Body: `{ title, note, author, targets, record, keepOnFlight }`; only `title` and `targets` are required. `400` if the record does not exist. `404` if a flight is not listed. |
| DELETE | `/api/alert_dismissals/{id}` | Undo a dismissal. Its flights no longer keep the alert. |

```typescript
{
  id: string;
  dismissedAt: number;        // UTC milliseconds
  title: string;              // what the alert said
  note: string;
  author: string;
  targets: {                  // 1 to 200
    flightId: number | null;  // null while the flight is deleted
    type: 'aircraft' | 'battery' | 'payload' | 'controller';
    serial: string;
    finding: string;          // 'cellSpread', 'lowCell', 'fault:<name>:<cell>' or 'code:<DJI code as a decimal number>'
  }[];
  record: {                   // what the alert was turned into; null when only dismissed
    kind: 'defect' | 'maintenance';
    id: string;               // may have been deleted since
  } | null;
  keepOnFlight: boolean;      // whether its flights list it under keptAlerts
}
```

---

## Equipment

Lists each profile's aircraft, batteries, payloads and controllers: those found in flights and those added by hand. An item is identified by its `type` (`aircraft`, `battery`, `payload` or `controller`) and its serial, which is stored in upper case.

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| GET | `/api/equipment` | List all items, in the format below. |
| POST | `/api/equipment` | Add an item that has not flown yet. Body: `{ type, serial, name, model, agency, notes, retired }`; `type` and `serial` are required. `409` if already listed. |
| PUT | `/api/equipment/{type}/{serial}` | Replace what is recorded about an item. Body: `{ name, model, agency, notes, retired }`. Fields left out become blank. |
| DELETE | `/api/equipment/{type}/{serial}` | Remove an item added by hand. `409` if it has flights; mark it as retired instead. Its maintenance history is kept. |

```typescript
{
  type: 'aircraft' | 'battery' | 'payload' | 'controller';
  serial: string;
  name: string;                  // The recorded values; blank when not set
  model: string;
  agency: string;
  notes: string;
  retired: boolean;
  detectedModel: string | null;  // From the latest flight; use it when `model` is blank
  detectedAgency: string | null; // From the first flight whose pilot has an agency; use it when `agency` is blank
  component: string | null;      // For payloads found in logs: 'camera', 'gimbal', ...
  flightIds: number[];           // Oldest first
}
```

`name` and `retired` are stored as the display name used by the rest of the app, where `[X]` marks retired equipment.

`POST /api/maintenance_logs` accepts aircraft, batteries and payloads. Aircraft and payload entries have one serial, battery entries one or two.

`resetAt` is the end of the chosen day in UTC milliseconds; later flights count toward the next maintenance. An entry can name the service that was done; without `service` it is general maintenance:

```json
{
  "equipmentType": "aircraft",
  "serials": ["SERIAL"],
  "maintenanceDate": "2026-12-29",
  "resetAt": 1798617599999,
  "comment": null,
  "service": { "id": "3f0c…", "name": "Propellers" }
}
```

The services and their limits are in the profile setting `maintenance_services`, a JSON list of `{ "id", "name", "type", "limits": { "flights", "airtime", "days" } }`. `type` is `aircraft`, `battery` or `payload`, `airtime` is in hours, and a limit that does not apply is `null`.

---

## Equipment Health

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| GET | `/api/flight_health?flight_id={id}` | Health in one flight, in the format below. `404` if there is no such flight. |
| GET | `/api/flight_weather?flight_id={id}` | Airport weather report of one flight: `{ status: "found", metar }`, `{ status: "pending" }` while the server is still looking, or `{ status: "none" }`. `404` if there is no such flight. |
| GET | `/api/equipment_health` | Health in every flight, newest first. Leaves out `balance.cells`. |

```typescript
{
  flightId: number;
  aircraftSerial: string | null;
  controllerSerial: string | null;
  aircraftLevel: Level | null;    // Null when the log has no messages at all
  aircraftAlerts: Alert[];        // Warnings with a DJI code, except about batteries
  batteryAlerts: Alert[];         // These do not say which battery they mean
  batteries: {
    slot: number;
    serial: string | null;
    cycleCount: number | null;
    batteryLife: number | null;   // Percent
    maxTemperature: number | null;
    fullCapacity: number | null;  // mAh
    balance: {                    // Null when the log has no measured cell voltages
      typicalSpreadMv: number;    // Highest minus lowest cell: median of the flight
      maxSpreadMv: number;
      lowestV: number;
      weakestCell: number;        // Counted from 1
      cellCount: number;
      cells: { lowestV: number; deviationMv: number }[];
    } | null;
    findings: Finding[];
    level: Level | null;          // Null when there is nothing to judge by
  }[];
  firmware: Record<string, string>; // By part: 'aircraft', 'remoteController', 'battery1', ...
  software: { app?: string; appVersion?: string; appBuild?: string; controllerModel?: string; controllerSystem?: string };
}

type Level = 'ok' | 'caution' | 'warning';
type Alert = { code: string; message: string; level: Level; count: number; firstMs: number };
type Finding =
  | { kind: 'cellSpread'; level: Level; spreadMv: number }  // Typical spread: caution from 50 mV, warning from 100 mV
  | { kind: 'lowCell'; level: Level; lowestV: number }      // Caution below 3.3 V, warning below 3.0 V
  | { kind: 'fault'; level: Level; slot: number; fault: string; cell?: number; timestampMs: number };
```

Battery figures are calculated once and kept. The first request after an update can take a while with many flights.

Firmware, software and battery faults come from the log. DJI `.txt` logs have firmware. An Open DroneLog CSV can have all three in its `flight_details` metadata, as `firmware`, `software` and `batteryFaults`.

---

## Equipment Names

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| GET | `/api/equipment_names` | Get all custom drone and battery names. Returns tuple of `(batteries, drones)`. |
| POST | `/api/equipment_names` | Set custom name for equipment. Body: `{ serial, equipment_type, display_name }` |

---

## Utility Endpoints

| Method | Endpoint / Command | Description |
|--------|-------------------|-------------|
| GET | `/api/app_data_dir` | Get the application data directory path. |
| GET | `/api/battery_pairs` | Get normalized battery serial pair definitions from `battery-pair.json` (web mode). |
| GET | `/api/app_log_dir` | Get the application log directory path. |

---

## Response Types

### ImportResult

```typescript
interface ImportResult {
  success: boolean;
  flight_id: number | null;
  message: string;
  point_count: number;
  file_hash: string | null;
}
```

### Flight

```typescript
interface Flight {
  id: number;
  fileName: string;
  displayName: string;
  droneModel?: string;
  droneSerial?: string;
  aircraftName?: string;
  batterySerial?: string;
  startTime?: string;
  durationSecs?: number;
  totalDistance?: number;
  maxAltitude?: number;
  maxSpeed?: number;
  homeLat?: number;
  homeLon?: number;
  pointCount?: number;
  photoCount?: number;
  videoCount?: number;
  tags?: FlightTag[];
  color?: string;
  notes?: string;
  cycleCount?: number;
  rcSerial?: string;      // Remote controller serial number
  pilot: { id: string; name: string; pilotId: string; agency: string } | null; // Who flew
  crew: {                 // Who helped besides the pilot
    role: 'visualObserver' | 'payloadOperator' | 'instructor' | 'other';
    pilot: { id: string; name: string; pilotId: string; agency: string } | null; // null if not in the pilot list
    name: string;         // Only set without pilot
  }[];
  mission: { type: 'incident' } | { type: 'training' } | { type: 'other'; text: string } | null; // What it was for
  authority: { type: 'part107' | 'part91' | 'coa' | 'cow' | 'sgi' | 'none' } | { type: 'other'; text: string } | null; // Rules it was flown under; null: not set
  risk: {                 // Result of a flight risk assessment (FRAT)
    score: number;
    notes: string;
    approvedBy: string;
    level: 'low' | 'medium' | 'high' | null; // null if there were no limits
    scoredAt: number;     // When the score was entered, in UTC milliseconds
  } | null;
  keptAlerts: {           // Dismissed alerts that stay on the flight, latest first
    id: string;           // Of the dismissal; undo it to remove the mark
    title: string;
    note: string;
    author: string;
    keptAt: number;       // UTC milliseconds
    items: { type: 'aircraft' | 'battery' | 'payload' | 'controller'; serial: string }[]; // What it is about
  }[];
  batteryLife?: number;   // Battery capacity/life percentage
}
```

### FlightTag

```typescript
interface FlightTag {
  tag: string;
  tagType: 'auto' | 'manual';
}
```

### OverviewStats

```typescript
interface OverviewStats {
  totalFlights: number;
  totalDistanceM: number;
  totalDurationSecs: number;
  maxAltitudeM: number;
  maxDistanceM: number;
  maxSpeedMs: number;
  avgDistanceM: number;
  avgDurationSecs: number;
  totalDataPoints: number;
  totalPhotos: number;
  totalVideos: number;
  batteriesUsed: BatteryUsage[];
  dronesUsed: DroneUsage[];
  flightsByDate: FlightDateCount[];
  topFlights: TopFlight[];
  topDistanceFlights: TopDistanceFlight[];
  batteryHealthPoints: BatteryHealthPoint[];
}

interface BatteryUsage {
  batterySerial: string;
  flightCount: number;
  totalDurationSecs: number;
  maxCycleCount: number | null; // From DJI SmartBatteryStatic loop_times
}
```

### FlightMessage

```typescript
interface FlightMessage {
  timestampMs: number;       // Milliseconds from flight start
  messageType: 'tip' | 'warn' | 'caution';
  message: string;
}
```

### FlightDataResponse

Returned by `GET /api/flight_data`.

```typescript
interface FlightDataResponse {
  flight: Flight;
  telemetry: TelemetryData;        // Arrays of values per telemetry field, same length
  track: [number, number, number][]; // [longitude, latitude, altitude] tuples
  messages?: FlightMessage[];
}
```

`TelemetryData` contains parallel arrays (one value per telemetry frame) for fields such as `time`, `latitude`, `longitude`, `height`, `speed`, `battery`, `batteryVoltage`, `batteryTemp`, `cellVoltages`, `pitch`, `roll`, `yaw`, `rcSignal`, `satellites`, `distanceToHome`, and others. All arrays share the same length as `time`.

---

## Error Handling

All endpoints return errors as HTTP status codes with JSON error body `{ "error": "message" }`

Common error scenarios:
- `404` - Flight not found
- `400` - Invalid parameters
- `500` - Database or parsing error

---

## Rate Limits

- DJI API key fetch: Subject to DJI API rate limits
- Local operations: No limits (all processing is local)

---

## Authentication

The application supports optional per-profile password protection:

- Password-protected profiles require authentication via `POST /api/profiles/switch`. A session token is issued and must be sent as `X-Session` header. Unprotected profiles work without authentication.

### Headers (Web/Docker)

| Header | Required | Description |
|--------|----------|-------------|
| `X-Profile` | Always | The active profile name (defaults to `default`) |
| `X-Session` | When profile is protected | Session token from successful authentication |

### Data Storage

All data is stored on the server:
- **Data**: `/data/drone-logbook/` (persistent volume)
- **Password hashes**: Stored in `profile_auth.json` (argon2id)
- **Sessions**: In-memory only (lost on server restart)

The DJI API key (for log decryption) is stored in `config.json` and never sent anywhere except the official DJI API.

### Security Limitations

> [!WARNING]
> TAK UAS Log does **not** include built-in TLS. For internet-facing deployments, always use a reverse proxy with TLS termination.

| Area | Limitation |
|------|------------|
| **Transport** | No TLS — passwords and tokens are plaintext over HTTP |
| **Sessions** | In-memory; server restart invalidates all sessions |
| **Rate limiting** | Per-profile lockout only (5 attempts / 60s); no global IP-based limiting |
| **CSRF** | No CSRF tokens; relies on same-origin policy |
| **Multi-instance** | Session store not shared across backend instances |


## Flight Chat

Chat routes use the existing `X-Session` / `X-Profile` authorization boundary. Requests are restricted to the resolved profile; tools cannot select another profile. Streaming execution rechecks authorization before provider/tool rounds.

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/chat/operation` | Body `{ operation, payload }`. Operations: `connection`, `save_connection`, `remove_connection`, `models`, `test`, `list`, `conversation`, `delete`. |
| GET | `/api/chat/conversations` | List conversation summaries. Optional `?id=...` returns one conversation without internal provider continuation items. |
| POST | `/api/chat/send` | SSE event stream. Body `{ request_id, conversation_id?, message, timezone, unit_system }`. `request_id` is a UUID. |
| POST | `/api/chat/cancel` | Body `{ request_id }`. Stops only the matching request in the caller's profile. |

Connection input: `{ provider: "openai" | "custom", base_url, api_format: "responses" | "chat_completions", model, api_key? }`. Omit `api_key` to preserve the saved key for the same URL; send an empty string to explicitly clear it. Moving to a different URL requires an explicit key choice. Public connection responses contain `has_api_key`, never the key.

`models` and `test` accept a connection input as payload to test unsaved settings; use `null` for the saved connection. `test` sends a synthetic billable request with no flight data. `conversation` and `delete` use payload `{ id }`.

SSE events have a `type`: `conversation`, `text_delta`, `tool_started`, `result`, `usage`, `completed`, or `error`. Errors after stream startup arrive as an `error` event. Client disconnection cancels the active work.

See [chat.md](chat.md) for tool schemas, encrypted storage and deployment details.

## Device uploads

`POST /upload/v1/logs` and `GET /upload/v1/status` accept only an upload key, sent as `Authorization: Bearer odl_up_...`. Upload keys cannot authenticate any `/api/` operation. See the [Device Upload API](upload-api.md).

Keys are managed with the app's own authorization, for the caller's profile:

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/upload-keys` | List keys, without the keys themselves. |
| POST | `/api/upload-keys` | Body `{ profile, name }`. Returns `{ key, info }`. |
| GET | `/api/upload-keys/{id}/key` | Show a key again. Returns `{ key }`, or `404` if it was created before keys could be viewed. |
| DELETE | `/api/upload-keys/{id}` | Revoke a key immediately. |

## MCP external agents

`POST /mcp` provides authenticated, read-only MCP Streamable HTTP for profiles that allow external agents in Settings. Each bearer grant is fixed to one profile; `X-Profile` cannot override it. MCP bearer tokens cannot authenticate any `/api/` operation. Unsupported GET/DELETE streams return 405 after authentication; sessions and standalone SSE streams are not used.

`POST /api/mcp/operation` is the app-authenticated management endpoint. Body: `{ "profile": "default", "operation": "status", "payload": null }`. Operations are `status`, `set_enabled` (payload `{enabled}`), `generate` (payload `{name, timezone}`), and `revoke` (payload `{id}`). `ODL_MCP_ENABLED` only sets where profiles start. These operations are not MCP tools.

See [MCP access](mcp.md) for pairing, supported protocol versions, client configurations, read-only restrictions and limits.
