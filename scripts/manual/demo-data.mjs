// Fills an EMPTY server with a made-up fleet, for the screenshots of the user manual.
//   node scripts/manual/demo-data.mjs http://127.0.0.1:3080
// It stops if the server already has flights. People, serial numbers and flights are invented.
const base = `${process.argv[2] ?? 'http://127.0.0.1:3080'}/api`;
const DAY = 86_400_000;
const today = new Date(new Date().toISOString().slice(0, 10)).getTime();
const day = (offset) => new Date(today + offset * DAY).toISOString().slice(0, 10);

async function call(method, path, body) {
  const form = body instanceof FormData;
  const response = await fetch(base + path, {
    method,
    headers: { 'X-Profile': 'default', ...(form || !body ? {} : { 'Content-Type': 'application/json' }) },
    body: form ? body : body && JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

if ((await call('GET', '/flights')).length > 0) throw new Error('This server already has flights. Use an empty one.');

const PILOTS = {
  dana: { name: 'Dana Reyes', pilot_id: 'P-101', agency: 'Clear Creek Rescue' },
  sam: { name: 'Sam Okafor', pilot_id: 'P-102', agency: 'Clear Creek Rescue' },
  lee: { name: 'Lee Novak', pilot_id: 'P-201', agency: 'Foothills Fire' },
};
const AIRCRAFT = {
  falcon: { model: 'DJI Matrice 350 RTK', name: 'Falcon 1', serial: 'DEMO-M350-01', batteries: ['DEMO-TB65-A', 'DEMO-TB65-B'], camera: ['DEMO-H20N-01', 'Zenmuse H20N'], cells: 12, volts: 3.98 },
  heron: { model: 'DJI Matrice 30T', name: 'Heron 2', serial: 'DEMO-M30T-02', batteries: ['DEMO-TB30-C', 'DEMO-TB30-D'], cells: 6, volts: 4.1 },
  swift: { model: 'DJI Mavic 3 Enterprise', name: 'Swift 3', serial: 'DEMO-M3E-03', batteries: ['DEMO-M3-E'], cells: 4, volts: 4.15 },
};
const SITES = {
  lookout: [39.715, -105.229, 2159], creek: [39.7536, -105.2290, 1740],
  lake: [39.7360, -105.1600, 1720], ridge: [39.6930, -105.2040, 1890],
};

const csv = (value) => {
  const text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const wrap = (degrees) => ((((degrees + 180) % 360) + 360) % 360) - 180;
const round = (value, digits = 2) => Number(value.toFixed(digits));

/** A loop out to a search area, two circles there, and back. `weak` lets a cell of the second battery sag. */
function samples({ aircraft, site, seconds, height, weak, adsb }) {
  const far = seconds * 1.1 - height; // so that every flight has another length
  const radius = 90 + height;
  const [lat0, lng0, ground] = SITES[site];
  const { batteries, cells, volts } = AIRCRAFT[aircraft];
  const step = seconds > 300 ? 1 : 0.5;
  const rows = [];
  let before = null;
  for (let time = 0; time <= seconds; time += step) {
    const part = time / seconds;
    const out = Math.min(1, part / 0.25, (1 - part) / 0.25);
    const angle = Math.PI * 4 * Math.min(1, Math.max(0, (part - 0.25) / 0.5));
    const reach = far * out;
    const circling = part > 0.25 && part < 0.75;
    const x = reach + (circling ? radius * Math.sin(angle) : 0);
    const y = reach * 0.55 + (circling ? radius * (1 - Math.cos(angle)) : 0);
    const up = height * Math.min(1, part / 0.08, (1 - part) / 0.08) + 6 * Math.sin(part * 23) * out;
    const [dx, dy, dz] = before ? [x - before[0], y - before[1], up - before[2]] : [0, 1, 0];
    before = [x, y, up];
    const speed = Math.hypot(dx, dy) / step;
    const heading = wrap((Math.atan2(dx, dy) * 180) / Math.PI);
    const distance = Math.hypot(x, y);
    const charge = 97 - part * 58;
    const cellVolts = (slot) => Array.from({ length: cells }, (_, cell) =>
      round(volts - part * 0.42 - (cell % 3) * 0.004 - (weak && slot === 2 && cell === 6 ? 0.075 + part * 0.05 : 0), 3));
    const row = {
      time_s: time, lat: round(lat0 + y / 111_320, 7), lng: round(lng0 - x / (111_320 * Math.cos((lat0 * Math.PI) / 180)), 7),
      alt_m: round(Math.max(0, up)), altitude_m: round(ground + up), height_m: round(Math.max(0, up)), distance_to_home_m: round(distance), speed_ms: round(speed),
      velocity_x_ms: round(dy / step), velocity_y_ms: round(dx / step), velocity_z_ms: round(-dz / step),
      pitch_deg: round(-speed * 0.9, 1), roll_deg: round(circling ? 7 * Math.cos(angle) : 0, 1), yaw_deg: round(-heading, 1),
      gimbal_pitch_deg: circling ? -38 : -15, gimbal_roll_deg: 0, gimbal_yaw_deg: round(wrap(-heading + (circling ? 62 : 0)), 1),
      battery_percent: Math.round(charge), battery_temp_c: round(24 + part * 13, 1), satellites: 17 + Math.round(3 * Math.sin(part * 9)),
      rc_uplink: Math.round(Math.max(28, 100 - distance / 9)), rc_downlink: Math.round(Math.max(34, 100 - distance / 11)),
      rc_aileron: round(circling ? 35 * Math.sin(angle) : 0, 0), rc_elevator: round(out < 1 ? 55 : 20, 0), rc_throttle: round(part < 0.08 ? 60 : 0, 0), rc_rudder: circling ? 22 : 0,
      is_photo: circling && time % 20 === 0 ? 1 : 0, is_video: part > 0.35 && part < 0.6 ? 1 : 0,
    };
    batteries.forEach((_, index) => {
      const values = cellVolts(index + 1);
      const total = round(values.reduce((sum, value) => sum + value, 0));
      if (index === 0) row.battery_voltage_v = total;
      if (batteries.length === 1) row.cell_voltages = values;
      else {
        const key = `battery[${index + 1}]`;
        Object.assign(row, {
          [`${key}.chargeLevel`]: Math.round(charge - index), [`${key}.voltage`]: total, [`${key}.temperature`]: round(24 + part * 13 + index, 1),
          [`${key}.cellVoltages`]: values, [`${key}.fullCapacity`]: 5710 - index * 120, [`${key}.currentCapacity`]: Math.round((5710 - index * 120) * charge / 100),
        });
      }
    });
    if (adsb && time % 5 === 0) {
      Object.assign(row, {
        'adsb.icao': 'A0DE10', 'adsb.warningLevel': part > 0.4 && part < 0.6 ? 2 : 1, 'adsb.distance': Math.round(900 + Math.abs(part - 0.5) * 9000),
        'adsb.altitude': Math.round(ground + 420), 'adsb.relativeAltitude': 330, 'adsb.heading': 75,
        'adsb.latitude': round(lat0 + 0.006 + (part - 0.5) * 0.02, 6), 'adsb.longitude': round(lng0 - 0.004 + (part - 0.5) * 0.09, 6),
      });
    }
    rows.push(row);
  }
  return rows;
}

async function importFlight(flight) {
  const { name, daysAgo, hour, aircraft, pilot, messages, site } = flight;
  const craft = AIRCRAFT[aircraft];
  const [lat, lng] = SITES[site];
  const [firstPack] = craft.batteries;
  const metadata = {
    display_name: name, drone_model: craft.model, aircraft_name: craft.name, drone_serial: craft.serial, battery_serial: firstPack,
    rc_serial: aircraft === 'swift' ? 'DEMO-RC-22' : 'DEMO-RC-11', start_time: `${day(-daysAgo)}T${hour}:00Z`, home_lat: lat, home_lon: lng, pilot: PILOTS[pilot],
    flight_details: {
      schemaVersion: 1,
      serials: { ...Object.fromEntries(craft.batteries.map((serial, index) => [`battery${index + 1}`, serial])), ...(craft.camera && { camera1: craft.camera[0] }) },
      equipmentNames: craft.camera && { [craft.camera[0]]: craft.camera[1] },
      firmware: { aircraft: '10.01.0032', remoteController: '02.01.0700', battery1: '09.03.0110', ...(craft.batteries[1] && { battery2: '09.03.0110' }) },
      software: { app: 'ATAKPilot2', appVersion: '1.41.57', controllerModel: 'DJI RC Plus', controllerSystem: 'Android 10' },
      ...(craft.batteries[1] && { batteries: craft.batteries.map((serial, index) => ({ slot: index + 1, serial, cycleCount: 84 + index * 9 })) }),
    },
  };
  const rows = samples(flight);
  const columns = [...new Set(rows.flatMap(Object.keys)), 'Metadata', 'Messages'];
  Object.assign(rows[0], { Metadata: metadata, Messages: messages ?? [] });
  const text = [columns.join(','), ...rows.map((row) => columns.map((column) => csv(row[column])).join(','))].join('\n');
  const form = new FormData();
  form.append('file', new Blob([text], { type: 'text/csv' }), `${day(-daysAgo)}_${name.replace(/\W+/g, '-')}.csv`);
  const result = await call('POST', '/import', form);
  if (!result.success) throw new Error(`${name}: ${result.message}`);
}

const MESSAGES = [
  { timestamp_ms: 95_000, type: 'tip', message: 'Obstacle avoidance is on.' },
  { timestamp_ms: 262_000, type: 'warn', message: 'Strong wind. Fly with caution.' },
  { timestamp_ms: 401_000, type: 'warn', message: 'Aircraft signal weak. Adjust antennas.' },
];
// With DJI codes: the second one never gives an alert.
const CODED = [
  { timestamp_ms: 210_000, type: 'warn', message: 'Compass interference. Move away from metal objects', code: '0x16100083' },
  { timestamp_ms: 585_000, type: 'warn', message: 'Area under aircraft unsuitable for landing. Control aircraft to land in safe area', code: '522190848' },
];
const WIND = [{ timestamp_ms: 240_000, type: 'warn', message: 'Strong wind. Fly with caution', code: '0x1611000A' }];
const incident = { type: 'incident' };
const training = { type: 'training' };
const other = (text) => ({ type: 'other', text });
// name, days ago, UTC start, aircraft, pilot, site, seconds, height, mission, authority, FRAT score
const FLIGHTS = [
  ['Missing hiker, Lookout Mountain', 2, '17:20', 'falcon', 'dana', 'lookout', 540, 85, incident, { type: 'coa' }, 24],
  ['Creek crossing check', 4, '18:05', 'heron', 'lee', 'creek', 380, 45, other('Public event'), { type: 'part107' }, 11],
  ['Night search drill', 7, '02:10', 'falcon', 'sam', 'lake', 460, 60, training, { type: 'coa' }, 31],
  ['Grass fire, south ridge', 11, '20:40', 'heron', 'lee', 'ridge', 620, 95, incident, { type: 'sgi' }, 42],
  ['Mapping practice', 15, '16:30', 'swift', 'sam', 'lake', 410, 70, training, { type: 'part107' }, 9],
  ['Swift water training', 19, '17:45', 'falcon', 'dana', 'creek', 500, 50, training, { type: 'part107' }, 14],
  ['Trail survey', 26, '16:10', 'swift', 'dana', 'lookout', 450, 80, other('Survey'), { type: 'part107' }, 12],
  ['Vehicle search, ridge road', 33, '21:15', 'heron', 'sam', 'ridge', 520, 75, incident, { type: 'coa' }, 27],
  ['Battery test', 38, '18:30', 'falcon', 'sam', 'lake', 300, 40, other('Equipment test'), { type: 'none' }, null],
  ['Smoke report check', 47, '19:20', 'heron', 'lee', 'lookout', 480, 90, incident, { type: 'coa' }, 22],
  ['New pilot check flight', 55, '17:00', 'swift', 'lee', 'lake', 360, 45, training, { type: 'part107' }, 10],
  ['Rope rescue training', 64, '16:50', 'falcon', 'dana', 'lookout', 560, 65, training, { type: 'part107' }, 18],
  ['Lake ice survey', 78, '18:15', 'swift', 'sam', 'lake', 430, 55, other('Survey'), { type: 'part107' }, 13],
  ['Missing kayaker', 90, '20:05', 'falcon', 'dana', 'lake', 590, 70, incident, { type: 'coa' }, 29],
];
await call('POST', '/settings/value', { key: 'frat_limits', value: JSON.stringify({ medium: 20, high: 40 }) });
for (const [name, daysAgo, hour, aircraft, pilot, site, seconds, height] of FLIGHTS) {
  const main = daysAgo === 2;
  await importFlight({ name, daysAgo, hour, aircraft, pilot, site, seconds, height, weak: aircraft === 'falcon', adsb: main, messages: main ? MESSAGES : daysAgo === 11 ? CODED : daysAgo === 47 ? WIND : undefined });
}
const flights = Object.fromEntries((await call('GET', '/flights')).map((flight) => [flight.displayName, flight.id]));
for (const [name, , , , , , , , mission, authority, score] of FLIGHTS) {
  await call('POST', '/flights/tags/remove', { flight_id: flights[name], tag: 'Re-imported' });
  await call('PUT', '/flights/mission', { flight_id: flights[name], mission });
  await call('PUT', '/flights/authority', { flight_id: flights[name], authority });
  if (score) await call('PUT', '/flights/risk', { flight_id: flights[name], risk: { score, notes: score > 20 ? 'Second observer on the ridge, landing area cleared.' : '', approvedBy: 'Chief Morgan' } });
}
await call('POST', '/alert_dismissals', {
  title: 'Strong wind. Fly with caution', note: 'Gusts of 28 mph on the ridge. Crew agreed to stay below 300 ft.', author: 'Chief Morgan', keepOnFlight: true,
  targets: [{ flightId: flights['Smoke report check'], type: 'aircraft', serial: AIRCRAFT.heron.serial, finding: `code:${0x1611000A}` }],
});
const [first, , night, fire] = FLIGHTS.map(([name]) => flights[name]);

const pilots = Object.fromEntries((await call('GET', '/pilots')).map((pilot) => [pilot.name, pilot]));
const details = {
  'Dana Reyes': ['part107', '4100001', day(-600), day(130), 'Night qualified'],
  'Sam Okafor': ['part107', '4100002', day(-700), day(24), 'Recurrent training booked'],
  'Lee Novak': ['coa_cow', 'COA-17', day(-400), day(-6), ''],
};
for (const [name, [type, licenseNumber, issuedOn, expiresOn, notes]] of Object.entries(details)) {
  const { id, pilotId, agency } = pilots[name];
  await call('PUT', `/pilots/${id}`, { name, pilotId, agency, credentials: { type, licenseNumber, issuedOn, expiresOn, notes } });
}
await call('PUT', '/flights/crew', { flight_id: first, crew: [{ role: 'visualObserver', pilot: pilots['Sam Okafor'].id }, { role: 'payloadOperator', name: 'Kim Alvarez' }] });
await call('PUT', '/flights/crew', { flight_id: night, crew: [{ role: 'instructor', pilot: pilots['Dana Reyes'].id }] });
await call('PUT', '/flights/notes', { flight_id: first, notes: 'Searched the east slope along the trail. Hiker found at 10:26 near the second switchback and guided to the ground team.' });
await call('POST', '/flights/tags/add', { flight_id: first, tag: 'Search and rescue' });

const report = (type, serial, title, flightId, occurredOn, severity, note) =>
  call('POST', '/defects', { type, serial, title, flightId, occurredOn, stage: 'reported', severity, note, author: 'Dana Reyes' });
const propeller = await report('aircraft', 'DEMO-M30T-02', 'Nick in rear left propeller', fire, day(-11), 'grounded', 'Seen after landing. Do not fly before it is replaced.');
await call('POST', `/defects/${propeller.id}/events`, { stage: 'inRepair', severity: 'grounded', note: 'New propellers ordered.', author: 'Lee Novak' });
await report('battery', 'DEMO-TB65-B', 'Cell 7 weaker than the others', first, day(-2), 'minor', 'Watch it on the next flights.');

for (const [name, registration, months] of [['falcon', 'FA3DEMO001', 20], ['heron', 'FA3DEMO002', 27], ['swift', 'FA3DEMO003', 9]]) {
  await call('PUT', `/equipment/aircraft/${AIRCRAFT[name].serial}`, { name: AIRCRAFT[name].name, registration, registrationExpiresOn: day(months * 30) });
}

await call('POST', '/settings/value', { key: 'maintenance_services', value: JSON.stringify([
  { id: 'props', name: 'Propellers', type: 'aircraft', limits: { flights: 5, airtime: null, days: 90 } },
  { id: 'firmware', name: 'Firmware check', type: 'aircraft', limits: { flights: null, airtime: null, days: 120 } },
]) });
const maintain = async (aircraft, daysAgo, comment, service) => {
  for (const name of aircraft) {
    await call('POST', '/maintenance_logs', {
      equipmentType: 'aircraft', serials: [AIRCRAFT[name].serial], maintenanceDate: day(-daysAgo), resetAt: today - daysAgo * DAY, comment, service });
  }
};
await maintain(['falcon', 'swift'], 40, 'All replaced', { id: 'props', name: 'Propellers' });
await maintain(['falcon', 'heron', 'swift'], 60, 'Latest version installed', { id: 'firmware', name: 'Firmware check' });
await call('POST', '/profiles/switch', { name: 'training', create: true }); // A second profile, for the menu.
await call('POST', '/profiles/switch', { name: 'default' });
for (const name of ['Falcon 1 controller', 'Heron 2 controller']) await call('POST', '/upload-keys', { profile: 'default', name });
console.log(`${FLIGHTS.length} made-up flights added.`);
