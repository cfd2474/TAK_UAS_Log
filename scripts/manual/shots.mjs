/** The pictures of the user manual, and how to get to each. See screenshots.mjs for the helpers. */
const MAIN = 'Missing hiker';
const flight = (code, wait = 0) => `await openFlight('${MAIN}'); await wait(${wait}); ${code}`;
const page = (name, code) => `await click('${name}'); await wait(1500); ${code}`;
// The address is that of a server behind HTTPS, as it should be.
const inSettings = (code) => `await settings(); document.querySelectorAll('input').forEach((e) => { if (e.value.startsWith('http://')) e.value = e.value.replace('http://', 'https://'); }); ${code}`;
const MAP = "document.querySelector('.maplibregl-map')";
const TALL = 1500;

export default [
  // Overview and layout
  { name: 'overview', width: 1600, height: 1000, code: page('Overview', "await wait(2000); document.querySelectorAll('.overflow-x-auto').forEach((e) => { e.scrollLeft = e.scrollWidth; });") },
  { name: 'flight-page', width: 1500, height: 1000, code: flight('', 6000) },
  { name: 'import', code: "await click('Flights'); await click('Import — click'); mark(withText('Browse').parentElement.parentElement);" },
  { name: 'flight-list', height: 900, margin: 0, code: "await click('Flights'); const list = [...document.querySelectorAll('[data-flight-id]')]; mark(list[0], list[5]);" },
  { name: 'flight-menu', height: 900, code: "await click('Flights'); menu(document.querySelector('[data-flight-id]')); await wait(400); mark(withText('Regenerate Smart Tags').parentElement);" },
  { name: 'filters', height: 1300, code: "await click('Flights'); await click('Filters — click'); mark(withText('Set pilot for filtered').parentElement.parentElement);" },
  // The flight record
  { name: 'title-card', code: flight("mark(document.querySelector('header.mb-3'));") },
  { name: 'pilot-and-crew', code: flight("mark(document.querySelector('section[aria-label=Pilot]').parentElement);") },
  { name: 'crew-dialog', code: flight("document.querySelector('button[aria-label^=\"Crew:\"]').click(); await wait(600); mark(dialog());") },
  { name: 'flight-record', height: 1200, code: flight("mark(document.querySelector('header.mb-3'), withText('Notes', 'label, h3').closest('section, div'));") },
  { name: 'frat-dialog', code: flight("document.querySelector('section[aria-label=\"FRAT score\"] button').click(); await wait(600); mark(dialog());") },
  { name: 'weather', height: 1100, code: flight("document.querySelector('button[title=\"Flight weather\"]').click(); await wait(6000); mark(withText('Flight Weather', 'h2').parentElement.parentElement.parentElement);") },
  { name: 'charts', width: 1700, height: 1300, code: flight("mark(withText('Telemetry Data', 'h2').closest('.card'));", 2000) },
  { name: 'replay', width: 1500, height: 900, code: flight(`document.querySelector('button[title="Collapse panel"]').click(); await wait(1500); await click('Map Settings'); const slider = ${MAP}.parentElement.parentElement.querySelector('input[type=range]'); set(slider, String(Number(slider.max) * 0.5)); await wait(6000); mark(${MAP}.parentElement);`, 5000) },
  { name: 'path-colors', width: 1500, height: 900, code: flight(`document.querySelector('button[title="Collapse panel"]').click(); await wait(1500); await choose('Start → End', 'RC Uplink'); await click('Reset', 'button', 5000); mark(${MAP}.parentElement);`, 3000) },
  { name: 'flight-messages', code: flight("document.querySelector('button[aria-label=\"View flight messages\"]').click(); await wait(800); mark(document.querySelector('[role=dialog]'));") },
  { name: 'flight-health', height: 1100, code: flight("mark(withText('Health', 'h2, h3').closest('section'));") },
  { name: 'flight-data', height: 1100, code: flight("mark(withText('All Flight Data', 'h2, h3').closest('section'));", 2000) },
  { name: 'nearby-aircraft', height: 1100, code: flight("await click('Nearby aircraft · ADS-B', 'button', 2000); mark(dialog());") },
  // Pages
  { name: 'alerts', height: 1100, code: page('Alerts', "mark(box('Alerts'));") },
  { name: 'kept-warning', code: "await openFlight('Smoke report check'); mark(document.querySelector('header.mb-3'));" },
  { name: 'alert-dialog', height: 1100, code: page('Alerts', "[...document.querySelectorAll('table[aria-label=Alerts] tbody button')].find((e) => e.textContent.startsWith('Compass')).click(); await wait(500); set(dialog().querySelector('textarea'), 'Took off next to a truck'); set(dialog().querySelector('input'), 'Chief Morgan'); mark(dialog());") },
  { name: 'equipment', width: 1850, height: 1100, code: page('Equipment', "mark(box('Equipment'));") },
  { name: 'equipment-health', height: 1100, code: page('Equipment', "mark(box('Health'));") },
  { name: 'defects', height: 1100, code: page('Equipment', "mark(box('Defects'));") },
  { name: 'defect-history', height: 1100, code: page('Equipment', "await click('Nick in rear', 'button', 900); mark(dialog());") },
  { name: 'service-dialog', height: 1300, code: page('Equipment', "[...document.querySelectorAll('button')].filter((e) => e.textContent.trim() === '+ Add service')[1].click(); await wait(800); const [name, flights, , days] = dialog().querySelectorAll('input'); set(name, 'Motors'); set(flights, '200'); set(days, '365'); await wait(300); mark(dialog());") },
  { name: 'maintenance', height: TALL, code: page('Equipment', "mark(withText('Maintenance', 'h3').closest('.card') ?? withText('Maintenance', 'h3').parentElement.parentElement);") },
  { name: 'pilots', width: 1850, height: 900, code: page('Pilots', "mark(box('Pilots'));") },
  { name: 'pilot-form', height: 1000, code: page('Pilots', "document.querySelector('button[aria-label^=\"Edit pilot: Dana\"]').click(); await wait(600); mark(dialog());") },
  { name: 'aircraft-import', height: 900, code: page('Equipment', "await click('Import CSV'); mark(dialog());") },
  { name: 'pilot-import', height: 900, code: page('Pilots', "await click('Import CSV'); mark(dialog());") },
  { name: 'reports', height: 1100, code: page('Reports', "await click('By flight authority', 'button', 1200); mark(box('Reports'));") },
  { name: 'report-editor', height: 1200, code: page('Reports', "await click('Flight log', 'button', 800); await click('Modify', 'button', 800); mark(dialog());") },
  { name: 'html-report', height: 1300, code: "await click('Flights'); await click('Filters — click'); await click('Export filtered'); await click('HTML Report', 'button', 800); mark(withText('HTML Report', 'h2').parentElement.parentElement.parentElement);" },
  { name: 'manual-entry', height: 1200, code: "await click('Flights'); await click('Import — click'); await click('Manual Entry', 'button', 800); mark(withText('Manual Flight Entry', 'h2').parentElement.parentElement);" },
  // Settings
  { name: 'settings', height: 1700, code: inSettings("mark(withText('Settings', 'h2').parentElement.parentElement);") },
  { name: 'frat-limits', height: 1100, code: inSettings("mark(box('FRAT risk levels', 'section'));") },
  { name: 'device-uploads', height: 1100, code: inSettings("mark(box('Device uploads', 'section'));") },
  { name: 'external-agents', height: 1100, code: inSettings("mark(box('External agents', 'section'));") },
  { name: 'profile-menu', code: "const button = document.querySelector('button[title^=\"Switch profile\"]'); button.click(); await wait(500); mark(button, button.nextElementSibling);" },
  { name: 'phone', width: 400, height: 860, mobile: true, code: 'await wait(1500);' },
  { name: 'phone-flight', width: 400, height: 860, mobile: true, code: `await click('Flights'); if (!document.querySelector('[data-flight-id]')?.getClientRects().length) await wait(500); [...document.querySelectorAll('[data-flight-id]')].find((e) => e.textContent.includes('${MAIN}')).click(); await wait(6000);` },
  // Last, because it adds a pilot who would show up in other pictures.
  { name: 'pilot-merge', height: 1300, code: "const none = { type: null, issuedOn: null, expiresOn: null, notes: '' }; await fetch('/api/pilots', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'D. Reyes', pilotId: 'P-110', agency: 'Clear Creek Rescue', credentials: { ...none, licenseNumber: '4100001' } }) }); " + page('Pilots', "await click('Find duplicates'); document.querySelector('button[aria-label^=\"Compare: Dana\"]').click(); await wait(500); mark(dialog());") },
];
