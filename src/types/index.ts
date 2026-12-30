/**
 * TypeScript interfaces matching Rust models
 * These are the data shapes exchanged with the server's REST API
 */

/** A flight tag with its type (auto/manual) */
export interface FlightTag {
  tag: string;
  tagType: 'auto' | 'manual';
}

export type EquipmentType = 'aircraft' | 'battery' | 'payload' | 'controller';
/** Equipment with maintenance limits and records. */
export type MaintainedType = Exclude<EquipmentType, 'controller'>;

/** A kind of maintenance besides the general one, such as "Propellers". */
export interface ServiceRef {
  id: string;
  name: string;
}

export interface MaintenanceLog {
  id: string;
  equipmentType: MaintainedType;
  serials: string[];
  maintenanceDate: string;
  resetAt: number;
  recordedAt: number;
  comment: string | null;
  /** As it was named then; null for general maintenance. */
  service: ServiceRef | null;
}

export type NewMaintenanceLog = Omit<MaintenanceLog, 'id' | 'recordedAt'>;

/** Who flew. Unset parts are empty strings. */
export interface PilotDetails {
  name: string;
  /** Certificate, badge or call number */
  pilotId: string;
  agency: string;
}

/** A pilot in the profile's list. `id` is the record, not the pilot's own ID. */
export interface Pilot extends PilotDetails {
  id: string;
}

export type PilotType = 'part107' | 'coa_cow' | 'other';

/** What a user recorded about a pilot. Only in the pilot list, never on a flight. */
export interface PilotCredentials {
  type: PilotType | null;
  licenseNumber: string;
  /** "YYYY-MM-DD" */
  issuedOn: string | null;
  /** "YYYY-MM-DD", the last valid day. */
  expiresOn: string | null;
  notes: string;
}

/** For adding or correcting a pilot. Without `credentials`, a listed pilot keeps the current ones. */
export interface PilotEdit extends PilotDetails {
  credentials?: PilotCredentials;
}

/** What importing one row does, or why it cannot be imported. */
export type ImportRow =
  | { result: 'added' | 'updated' | 'unchanged' }
  /** `reason` is the index of the earlier row with the same pilot or item. */
  | { result: 'repeats'; reason: number }
  | { result: 'invalid'; reason: string };

export interface PilotListEntry extends Pilot {
  credentials: PilotCredentials;
  /** Flights they flew. */
  flightCount: number;
  /** Flights they were in the crew of. */
  crewCount: number;
}

export type CrewRole = 'visualObserver' | 'payloadOperator' | 'instructor' | 'other';

/** Someone who helped with a flight besides its pilot. */
export interface CrewMember {
  role: CrewRole;
  /** Null for someone who is not in the pilot list. */
  pilot: Pilot | null;
  /** Only set without `pilot`. */
  name: string;
}

/** What a flight was for. */
export type Mission = { type: 'incident' | 'training' } | { type: 'other'; text: string };

/** The rules a flight was flown under. "none" is an answer; a flight without one has null. */
export type Authority =
  | { type: 'part107' | 'part91' | 'coa' | 'cow' | 'sgi' | 'none' }
  | { type: 'other'; text: string };

export type RiskLevel = 'low' | 'medium' | 'high';

/** The result of a flight risk assessment (FRAT), as entered. */
export interface RiskEntry {
  score: number;
  /** What was done to lower the risk. */
  notes: string;
  approvedBy: string;
}

export interface Risk extends RiskEntry {
  /** By the limits that applied when the score was entered; null without limits. */
  level: RiskLevel | null;
  /** When the score was entered, in UTC milliseconds. */
  scoredAt: number;
}

/** What a user recorded about an item. Blank means not set. */
export interface EquipmentDetails {
  name: string;
  model: string;
  agency: string;
  notes: string;
  retired: boolean;
  /** FAA registration number. Aircraft only, like its expiry. */
  registration: string;
  /** "YYYY-MM-DD", the last valid day */
  registrationExpiresOn: string | null;
}

export interface NewEquipment extends EquipmentDetails {
  type: EquipmentType;
  serial: string;
}

/** An item added by hand or found in flights. Detected values apply where the recorded one is blank. */
export interface Equipment extends NewEquipment {
  detectedModel: string | null;
  detectedAgency: string | null;
  /** For payloads found in logs: 'camera', 'gimbal' and so on. */
  component: string | null;
  /** Oldest first. */
  flightIds: number[];
}

export type DefectStage = 'reported' | 'inRepair' | 'testFlight' | 'closed';
/** `grounded`: the item must not fly until the defect is closed. */
export type DefectSeverity = 'minor' | 'major' | 'grounded';

/** What can be corrected afterwards. */
export interface DefectDetails {
  title: string;
  /** "YYYY-MM-DD" */
  occurredOn: string;
  /** The flight it was noticed in. */
  flightId: number | null;
}

/** An entry for a defect's history: how things stand from then on. */
export interface DefectUpdate {
  stage: DefectStage;
  severity: DefectSeverity;
  note: string;
  /** Who wrote it, as typed. */
  author: string;
}

export interface NewDefect extends DefectDetails, DefectUpdate {
  type: EquipmentType;
  serial: string;
}

/** A finding about one item in one flight, such as a warning with a DJI code. */
export interface AlertTarget {
  /** Null while the flight is deleted. */
  flightId: number | null;
  type: EquipmentType;
  serial: string;
  /** See `findingKey` in `lib/alertDecisions`. */
  finding: string;
}

/** The entry an alert was turned into. It may have been deleted since. */
export interface AlertRecord { kind: 'defect' | 'maintenance'; id: string }

/** An alert to dismiss, in every flight that led to it. */
export interface NewDismissal {
  /** What the alert said. */
  title: string;
  note: string;
  /** Who dismissed it, as typed. */
  author: string;
  targets: AlertTarget[];
  /** Null when it was only dismissed. */
  record: AlertRecord | null;
  /** Whether its flights show the alert from now on. */
  keepOnFlight: boolean;
}

/** A dismissed alert that its flight keeps showing until the dismissal is undone. */
export interface KeptAlert {
  /** Of the dismissal. */
  id: string;
  title: string;
  note: string;
  author: string;
  /** UTC milliseconds */
  keptAt: number;
  /** What it is about in this flight. */
  items: { type: EquipmentType; serial: string }[];
}

export interface Dismissal extends NewDismissal {
  id: string;
  /** UTC milliseconds */
  dismissedAt: number;
}

/** An airport weather report, kept with the flight. */
export interface Metar {
  station: string;
  name: string;
  /** From the takeoff point. */
  distanceM: number;
  /** ISO 8601 in UTC */
  observedAt: string;
  /** The report as it was issued. */
  raw: string;
  temperatureC: number | null;
  dewPointC: number | null;
  /** Null when calm, variable or not reported. */
  windDirectionDeg: number | null;
  windVariable: boolean;
  windSpeedKt: number | null;
  windGustKt: number | null;
  visibilityMiles: number | null;
  /** The visibility is at least the given one. */
  visibilityOrMore: boolean;
  pressureHpa: number | null;
  /** Codes such as "-RA BR". */
  weather: string | null;
  clouds: { cover: string; baseFt: number | null }[];
  flightCategory: string | null;
}

/** `none` is final; with `pending`, the server is still looking for a report. */
export type FlightWeather = { status: 'found'; metar: Metar } | { status: 'pending' } | { status: 'none' };

/** Something wrong with an item of equipment. */
export interface Defect extends DefectDetails {
  id: string;
  type: EquipmentType;
  serial: string;
  /** Oldest first, never empty. */
  events: (DefectUpdate & { recordedAt: number })[];
}

/** Flight metadata for list display */
export interface Flight {
  batteries?: BatteryInfo[];
  id: number;
  fileName: string;
  displayName: string;
  fileHash: string | null;
  droneModel: string | null;
  droneSerial: string | null;
  aircraftName: string | null;
  batterySerial: string | null;
  cycleCount: number | null;
  startTime: string | null;
  durationSecs: number | null;
  totalDistance: number | null;
  maxAltitude: number | null;
  maxSpeed: number | null;
  homeLat?: number | null;
  homeLon?: number | null;
  pointCount: number | null;
  photoCount: number | null;
  videoCount: number | null;
  tags?: FlightTag[];
  notes?: string | null;
  color?: string | null;
  rcSerial?: string | null;
  batteryLife?: number | null;
  pilot?: Pilot | null;
  crew?: CrewMember[];
  mission?: Mission | null;
  authority?: Authority | null;
  risk?: Risk | null;
  /** Latest first. */
  keptAlerts?: KeptAlert[];
}

/** Telemetry data formatted for ECharts */
export interface TelemetryData {
  /** Time in seconds from the first telemetry sample */
  time: number[];
  /** Milliseconds from flight start to the first telemetry sample */
  timeOffsetMs?: number;
  latitude?: (number | null)[];
  longitude?: (number | null)[];
  altitude?: (number | null)[];
  height: (number | null)[];
  vpsHeight: (number | null)[];
  /** Worked out in the browser from terrain data, in meters. */
  heightAboveGround?: (number | null)[];
  speed: (number | null)[];
  velocityX?: (number | null)[];
  velocityY?: (number | null)[];
  velocityZ?: (number | null)[];
  battery: (number | null)[];
  batteryVoltage: (number | null)[];
  batteryTemp: (number | null)[];
  /** Individual cell voltages per telemetry point (array of voltages) */
  cellVoltages?: (number[] | null)[];
  satellites: (number | null)[];
  rcSignal: (number | null)[];
  rcUplink?: (number | null)[];
  rcDownlink?: (number | null)[];
  pitch: (number | null)[];
  roll: (number | null)[];
  yaw: (number | null)[];
  gimbalPitch?: (number | null)[];
  gimbalRoll?: (number | null)[];
  gimbalYaw?: (number | null)[];
  rcAileron?: (number | null)[];
  rcElevator?: (number | null)[];
  rcThrottle?: (number | null)[];
  rcRudder?: (number | null)[];
  /** Photo capture indicator (true when taking photo) */
  isPhoto?: (boolean | null)[];
  /** Video recording indicator (true when recording) */
  isVideo?: (boolean | null)[];
  /** Flight mode (e.g., "GPS", "ATTI", "Sport") */
  flightMode?: (string | null)[];
  /** Battery current draw in A */
  batteryCurrent?: (number | null)[];
  /** Battery design / full charge capacity in mAh */
  batteryFullCapacity?: (number | null)[];
  /** Battery remaining capacity in mAh */
  batteryRemainedCapacity?: (number | null)[];
}

/** Message or informational event from a flight log */
export interface FlightMessage {
  source?: string | null;
  code?: string | null;
  timestampMs: number;
  messageType: 'info' | 'tip' | 'warn' | 'caution';
  message: string;
}

/** Complete flight data response from backend */
/** Where a flight took off. Each part can be unknown. */
export interface Place {
  /** The nearest town. */
  city: string | null;
  /** State or province. */
  region: string | null;
  country: string | null;
}

export interface FlightDataResponse {
  details?: FlightDetails;
  flight: Flight;
  place?: Place;
  telemetry: TelemetryData;
  /** GPS track: [lng, lat, height][] */
  track: [number, number, number][];
  /** App tip/warning messages */
  messages?: FlightMessage[];
}

export interface BatteryInfo {
  slot: number;
  serial: string | null;
  cycleCount: number | null;
  batteryLife: number | null;
  metadata: Record<string, unknown>;
}
export interface DetailSample {
  kind: string;
  slot: number;
  timestampMs: number;
  value: Record<string, any>;
}
export interface FlightDetails {
  equipmentNames?: Record<string, string>;
  schemaVersion: number;
  parserVersion: string | null;
  serials: Record<string, string | null>;
  firmware: Record<string, string | null>;
  software?: FlightSoftware;
  capabilities: string[];
  batteries: BatteryInfo[];
  samples: DetailSample[];
  messages: FlightMessage[];
}
/** The app that recorded a flight and the controller it ran on. */
export interface FlightSoftware {
  app?: string;
  appVersion?: string;
  appBuild?: string;
  controllerModel?: string;
  controllerSystem?: string;
}

export type HealthLevel = 'ok' | 'caution' | 'warning';

/** A warning with a DJI code; repeats in a flight are counted. */
export interface HealthAlert {
  code: string;
  message: string;
  level: HealthLevel;
  count: number;
  firstMs: number;
}

/** Something about a battery that needs attention. */
export type BatteryFinding = { level: HealthLevel } & (
  | { kind: 'cellSpread'; spreadMv: number }
  | { kind: 'lowCell'; lowestV: number }
  | { kind: 'fault'; slot: number; fault: string; cell?: number; timestampMs: number }
);

export interface CellBalance {
  /** Highest minus lowest cell: median of the flight. */
  typicalSpreadMv: number;
  maxSpreadMv: number;
  lowestV: number;
  /** Counted from 1. */
  weakestCell: number;
  cellCount: number;
  /** Only when asking for one flight. */
  cells?: { lowestV: number; deviationMv: number }[];
}

export interface BatteryHealth {
  slot: number;
  serial: string | null;
  cycleCount: number | null;
  batteryLife: number | null;
  maxTemperature: number | null;
  fullCapacity: number | null;
  /** Null when the log has no measured cell voltages. */
  balance: CellBalance | null;
  findings: BatteryFinding[];
  /** Null when there is nothing to judge by. */
  level: HealthLevel | null;
}

export interface FlightHealth {
  flightId: number;
  aircraftSerial: string | null;
  controllerSerial: string | null;
  aircraftLevel: HealthLevel | null;
  aircraftAlerts: HealthAlert[];
  /** These do not say which battery they mean. */
  batteryAlerts: HealthAlert[];
  batteries: BatteryHealth[];
  firmware: Record<string, string>;
  software: FlightSoftware;
}

export interface DetailPage { total: number; rows: DetailSample[]; distinctAircraft?: number }

export interface AdsbAircraftSummary {
  icao: string;
  firstSeenMs: number;
  lastSeenMs: number;
  closest: number | null;
  altitudeAtClosest: number | null;
  minAltitude: number | null;
  maxAltitude: number | null;
  minHeading: number | null;
  maxHeading: number | null;
  minWarning: number | null;
  maxWarning: number | null;
}

export interface AdsbSummaryPage {
  total: number;
  flightStartMs: number | null;
  rows: AdsbAircraftSummary[];
}

export interface BatteryUsage {
  batterySerial: string;
  flightCount: number;
  totalDurationSecs: number;
  maxCycleCount: number | null;
}

export interface DroneUsage {
  droneModel: string;
  droneSerial: string | null;
  aircraftName: string | null;
  flightCount: number;
}

export interface FlightDateCount {
  date: string;
  count: number;
}

export interface TopFlight {
  id: number;
  displayName: string;
  durationSecs: number;
  startTime: string | null;
}

export interface TopDistanceFlight {
  id: number;
  displayName: string;
  maxDistanceFromHomeM: number;
  startTime: string | null;
}

export interface BatteryHealthPoint {
  flightId: number;
  batterySerial: string;
  startTime: string | null;
  durationMins: number;
  deltaPercent: number;
  ratePerMin: number;
}

export interface OverviewStats {
  totalFlights: number;
  totalDistanceM: number;
  totalDurationSecs: number;
  totalPoints: number;
  totalPhotos: number;
  totalVideos: number;
  maxAltitudeM: number;
  maxDistanceFromHomeM: number;
  batteriesUsed: BatteryUsage[];
  dronesUsed: DroneUsage[];
  flightsByDate: FlightDateCount[];
  topFlights: TopFlight[];
  topDistanceFlights: TopDistanceFlight[];
  batteryHealthPoints: BatteryHealthPoint[];
}

/** Result from import_log command */
export interface ImportResult {
  success: boolean;
  flightId: number | null;
  message: string;
  pointCount: number;
  fileHash: string | null;
}

/** Flight statistics */
export interface FlightStats {
  durationSecs: number;
  totalDistanceM: number;
  maxAltitudeM: number;
  maxSpeedMs: number;
  avgSpeedMs: number;
  minBattery: number;
  homeLocation: [number, number] | null;
}

/** Chart series configuration */
export interface ChartSeries {
  name: string;
  data: (number | null)[];
  color: string;
  unit: string;
  visible: boolean;
}

/** Map viewport state */
export interface MapViewport {
  longitude: number;
  latitude: number;
  zoom: number;
  pitch: number;
  bearing: number;
}
