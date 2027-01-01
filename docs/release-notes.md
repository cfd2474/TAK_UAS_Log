# Release notes

Newest version first. To update, see [Updating](../README.md#updating).

TAK UAS Log is based on Open DroneLog 4.0.0 by Arpan Ghosh and counts on from that number. Its numbers are independent of later Open DroneLog versions. Versions before 4.11.0 were numbered afterwards and cannot be installed separately.

## v4.39.1 — 2027-01-01

- **Fixed:** during a flight replay with **Trace path** on, the **End** marker moved along with the aircraft. It now stays at the landing point.

## v4.39.0 — 2026-12-30

- **Keep a warning on the flight record:** select a health alert and then **Keep on flight record**. The alert goes away, and its flights show the warning at the top with your note and name until you remove it. See the [manual](../docs/manual.md#keep-a-warning-on-the-flight-record).
- **Find these flights:** the filter **Only flights with kept warnings** lists them, and the **Flight log** report and the HTML report have a **Kept warnings** field.

## v4.38.0 — 2026-12-30

- **Act on a health alert:** **Report a defect** opens the form with the item, flight, date and message filled in, and **Record maintenance** records work that is already done. Either one takes care of the alert, and the list **Handled** on the Alerts page shows what became of it. See the [manual](../docs/manual.md#deal-with-a-health-alert).
- **Open the entry from its alert:** selecting a defect under Alerts opens the defect, and selecting maintenance that is due lets you record it there.
- **Fixed:** battery warnings from logs that write DJI codes as plain numbers counted for the aircraft. They now count for the batteries.

## v4.37.0 — 2026-12-30

- **Deal with health alerts:** select a health alert to see the flights it comes from and open them. **Dismiss** removes it for these flights, with a note and a name if you like; it comes back only when a later flight has the same finding. **Don't alert for this message again** turns off one kind of message for the whole profile. Both can be undone at the bottom of the Alerts page, and the flight page always keeps the warning. See the [manual](../docs/manual.md#deal-with-a-health-alert).
- **No more alerts about the situation:** "Area under aircraft unsuitable for landing", "Gimbal pitch axis endpoint reached", "Aircraft on moving platform" and "Aircraft pitch angle too large" no longer give alerts or change an aircraft's status. All but the last can be turned on again.
- Every health finding now has its own alert, instead of one for each aircraft or battery.

## v4.36.1 — 2026-12-30

- **What an upload key can read:** since version 4.34.0, an upload key also lets its holder read the names, agencies and pilot IDs of all pilots in its profile. This applies to every key, including keys created before that version. Revoke keys that are no longer needed or whose device is lost.
- **Last use of upload keys:** **Device uploads** in Settings now shows when a key was last used for anything: an upload, a connection test or a download of the pilot list. Before, only uploads counted, so nobody could see that a key had read the pilot list. See the [manual](../docs/manual.md#device-uploads).

## v4.36.0 — 2026-12-30

- **Find duplicate pilots:** **Find duplicates** on the Pilots page lists records that may be the same person, such as the same name with another pilot ID, and merges two of them. You choose or enter the right value for each detail that differs. The merged pilot has the flights and crew entries of both, and later uploads with the old details go there too. Pilots who took part in the same flight cannot be merged. See the [manual](../docs/manual.md#pilots-page).

## v4.35.0 — 2026-12-30

- **Corrected pilots stay one pilot:** after you change a pilot's name, pilot ID or agency, uploads that still carry the old details go to the corrected pilot instead of adding a second one. Agency, name and pilot ID all have to match the old details, so flights of somebody else who has the old ID now are not mixed up. It works for changes made from this version on. See the [manual](../docs/manual.md#pilots-page).

## v4.34.0 — 2026-12-30

- **Pilot list for flight apps:** a flight app such as TAKPilot2 can download the profile's pilots as a CSV file with name, agency and pilot ID, so that a pilot is chosen instead of typed. Every upload key can do this; license details, dates and notes are never included. The app has to support it, see the [upload guide](../docs/upload-api.md#download-the-pilot-list).
- **Administrators:** a login proxy in front of the site has to let `GET /upload/v1/pilots.csv` through, like the upload address. Until then uploads keep working, and only the pilot list is not available.

## v4.33.0 — 2026-12-30

- **Import aircraft:** **Import CSV** on the Equipment page adds or completes many aircraft at once, with name, model, FAA registration number, registration expiry and serial number. It has a template to download and shows what will change before anything is saved. Flights, firmware and the other details fill in from flight logs with the same serial number. See the [manual](../docs/manual.md#equipment-page).

## v4.32.0 — 2026-12-30

- **Aircraft registration:** record each aircraft's **FAA registration number** and the date its **registration expires** with **Edit** on the Equipment page. The list shows both, with the date in amber within 60 days and in red once it has passed. [Alerts](../docs/manual.md#alerts-page) lists registrations that are about to expire or have expired. Backups include both. See the [manual](../docs/manual.md#equipment-page).

## v4.31.2 — 2026-12-30

- **Fixed:** the HTML report, the longest and furthest flights on **Overview** and the flight details on the Overview map now show times in the time zone where the flight took off, like the flight page. Before, they used the time zone of the computer.
- **Fixed:** the HTML report could list evening flights separately from the other flights of the same day.

## v4.31.1 — 2026-12-29

- **Fixed:** the charts on the flight page filled only part of their panel at some window widths.
- **Fixed:** the clock times in **Flight Messages** and in the chart tooltips now use the time zone where the flight took off, like the rest of the flight page. Before, they used the time zone of the computer.

## v4.31.0 — 2026-12-29

- **Update notice:** the bottom of every page shows **Update available** with the number when a newer version has been published. It is only a notice; an administrator updates the server. The server asks GitHub for it at most every 6 hours and sends no data from the app. Without internet access, nothing is shown. See the [manual](../docs/manual.md#app-version).

## v4.30.0 — 2026-12-29

- **User manual in the app:** **Docs** in Settings opens the [manual](../docs/manual.md) of the installed version, with contents and search. It works without access to GitHub. The manual is in English and now has a walkthrough, worked examples, a complete description of all settings, frequently asked questions and 40 pictures. The people and flights in it are made up.
- **Fixed:** the profile menu was cut off at the left edge of the window when chat was off.

## v4.29.0 — 2026-12-29

- **Flight authority:** record whether a flight was flown under **107**, **91**, a **COA**, **COW** or **SGI**, **None**, or **Other** with your own text, next to the mission type on the flight page. See the [manual](../docs/manual.md#flight-authority).
- Filter flights by flight authority, and see it in the new **By flight authority** report, the **Flight log** report, the HTML report and backups.
- **Fixed:** text in the filter lists was hard to read when the app was dark and the computer was set to light, or the other way round.

## v4.28.0 — 2026-12-29

- **Title card on the flight page:** the flight's name, place and start, and the aircraft, controller, batteries and payloads it was flown with, each with model, serial number and firmware. It replaces the labels at the top and **Flown with** in the Health section. See the [manual](../docs/manual.md#title-card).
- **Rename a flight on its own page** with the pencil next to its name.
- **Place of the flight:** the town nearest to the takeoff point, with its state or region. The server looks it up in its own list and sends the position to nobody.

## v4.27.1 — 2026-12-29

- **Pilot and crew have their own card** at the top of the flight page, with each person's role, pilot ID and agency. Set or change them there; the card replaces the small labels next to the date. See the [manual](../docs/manual.md#flight-crew).

## v4.27.0 — 2026-12-29

- **Camera direction in the replay:** a white cone on the aircraft shows where the camera points, separate from the arrow for the aircraft's own heading. It gets shorter the further the camera is tilted. See the [manual](../docs/manual.md#during-replay).
- The telemetry panel of the replay shows the camera's heading and tilt, and how far it is turned left or right of the aircraft.
- Both need a log with gimbal data. With several gimbals, the log has the heading of only one.

## v4.26.0 — 2026-12-29

- **More reports:** by crew member, mission type and risk level, and a list of defects with how long each was or has been open. **By pilot** also shows crew flights and crew time, separate from the pilot's own flight time. See the [manual](../docs/manual.md#reports-page).
- **Height above ground:** see how high the aircraft was over the ground directly below it, not just over the takeoff point. It is shown on the flight page, in the height chart and on the map. It is an estimate from the terrain data of the 3D map, without buildings and trees. See the [manual](../docs/manual.md#height-above-ground).
- **Signal strength on the map:** color the flight path by the signal from the controller to the aircraft or back. Parts without a reading for more than 5 seconds are gray. A scale shows which values the colors stand for.

## v4.25.0 — 2026-12-29

- **Maintenance by service type:** give propellers, motors, firmware checks or any other service its own interval by flights, flight hours or days, separately for aircraft, batteries and payloads. Recording one service restarts only that one. See the [manual](../docs/manual.md#services-with-their-own-interval).
- Existing limits and history stay as **General maintenance**.
- Alerts, the maintenance history and both maintenance reports name the service.
- Each item now shows whether maintenance is OK, due soon or due, with a bar for the days. The label before gave the days since the last maintenance as days overdue.
- A new service counts from the first flight of each item, so it can be due right away. If it was done before, record it with its date.

## v4.24.0 — 2026-12-29

- **FRAT score:** record the total of your own flight risk assessment on the flight page, with what was done to lower the risk and who approved the flight. The app adds when it was entered. See the [manual](../docs/manual.md#frat-score).
- **Risk levels:** set in Settings from which score a flight counts as medium or high risk. Flights keep the level they got when they were scored, even if the limits change.
- Filter flights by risk level. Score and level also appear in the HTML report, in the **Flight log** report and in backups.

## v4.23.0 — 2026-12-29

- **Mission type:** mark each flight as **Incident**, **Training** or **Other** with your own text, above the notes on the flight page. See the [manual](../docs/manual.md#mission-type).
- Filter flights by mission type. It also appears in the HTML report, in the **Flight log** report and in backups.

## v4.22.0 — 2026-12-29

- **Flight crew:** record who helped with a flight besides the pilot: visual observers, payload operators, instructors and others. Pick people from the pilot list or type a name. The crew appears on the flight page, in the HTML report and in backups. See the [manual](../docs/manual.md#flight-crew).
- Filter flights by crew member. The Pilots page shows each pilot's crew flights and crew time, separate from their flight time as a pilot.
- A pilot who is in a crew can only be deleted after being removed from it.

## v4.21.0 — 2026-12-29

- **Airport weather kept with each flight:** after a log is uploaded or imported, the server saves the METAR of the nearest station within 50 km that reported within an hour of takeoff. The weather window and the HTML report show the station, its distance, the decoded values and the original text. See the [manual](../docs/manual.md#weather-data).
- Without a station report, the weather is estimated as before and now marked **Estimated, not a station report**.
- **Older flights** get their report in the background, about one every 30 seconds. Flights older than 29 days depend on the archive of Iowa State University, which does not always answer; the server keeps trying.
- The server now contacts aviationweather.gov and, for older flights, mesonet.agron.iastate.edu by itself. It sends a rough area and time, but no pilot, aircraft, serial number or exact position.

## v4.20.0 — 2026-12-29

- **Alerts page:** one list of everything that needs attention: open defects, maintenance that is due or due soon, battery and aircraft health warnings, and pilot licenses that have expired or expire within 60 days. The new **Alerts** button shows how many there are. An alert disappears once its cause is resolved. See the [manual](../docs/manual.md#alerts-page).
- Alerts shows the name and license expiry date of pilots whose license needs renewing. Anyone who can open the profile sees them, as on the Pilots page.

## v4.19.0 — 2026-12-29

- **License expiry:** record when each pilot's license was issued and by when it has to be renewed. The Pilots page marks dates within 60 days and dates that have passed. The CSV template has both dates; files made with an older template still work. See the [manual](../docs/manual.md#pilots-page).
- **Recent flying:** the Pilots page shows each pilot's flights, flight time and night flights in the last 30, 60, 90 or 365 days. Night is worked out from the position of the sun at takeoff and landing.

## v4.18.0 — 2026-12-29

- **Defects:** report what is wrong with an aircraft, battery, payload or controller, on the Equipment page or on the page of a flight. Each defect has a severity, a stage from reported to closed, and a dated history of what was done. See the [manual](../docs/manual.md#defects).
- Equipment with open defects is marked in the equipment list, with **Do not fly** in red. This is a reminder; the app cannot stop a flight.

## v4.17.0 — 2026-12-28

- **Notes on every flight page:** type notes about a flight in the new field near the top of its page. Notes you already wrote from the flight list appear there too. See the [manual](../docs/manual.md#flight-notes).
- Flight notes can have up to 2,000 characters instead of 500, and the HTML report keeps their line breaks.

## v4.16.0 — 2026-12-28

- **Pilots page:** a new button at the top opens the list of pilots with their flights, flight time and distance. Add, edit and delete pilots there; it replaces the **Manage pilots** window. See the [manual](../docs/manual.md#pilots-page).
- **Pilot type, license number and notes** can be recorded for each pilot. The type is Part 107, COA/COW or Other. These details are only shown on the Pilots page, not in flights, exports or reports. Backups contain them.
- **Import pilots from a CSV file,** with a template to download. The import shows what will change before it saves anything.

## v4.15.2 — 2026-12-28

- **Flight weather is clearly historic:** the weather window shows the date and hour its values are for, in local time at the takeoff location. See the [manual](../docs/manual.md#weather-data).
- **No data instead of 0:** weather values missing from the archive are shown as "No data" in the weather window and the HTML report. Before, a missing wind speed looked like calm air.

## v4.15.1 — 2026-12-28

- **Nearby aircraft are recorded by default.** Updating also turns this on for every profile that never used the switch **Collect ADS-B data from logs** in Settings. A profile where it was turned off stays off. Flights imported while it was off have to be deleted and imported again to get their aircraft. See [Settings](../docs/manual.md#settings).
- Flights, Overview, Equipment and Reports open at the top of the page when you switch between them.

## v4.15.0 — 2026-12-28

- **Hills are easier to see:** the 3D flight map shades the slopes. The Topographic map keeps its own shading.
- **3D stays on:** changing the map type no longer removes the terrain and the flight path. Every flight opens in 3D, and zooming out to nearby aircraft keeps the tilted view.
- **The whole flight is in view** when you open it, and **Reset** returns to that view.
- The exact ground height at takeoff is no longer blocked. Ground heights come from `s3.amazonaws.com`; if your network blocks that address, the ground stays flat. See the [manual](../docs/manual.md#map-controls).

## v4.14.1 — 2026-12-25

- **Limit for wrong upload keys:** after 10 wrong keys in a minute, an address has to wait, and the server log names it. Devices with a working key are never held up. See [Reverse proxies](../docs/upload-api.md#reverse-proxies).

## v4.14.0 — 2026-12-25

- **Health in every flight:** cell balance of each battery with every cell, battery faults, and aircraft warnings with a DJI code. The [manual](../docs/manual.md#health) lists the limits.
- **Flown with:** each flight shows the aircraft, controller and battery serial numbers and firmware, the controller model and the app version, when the log contains them.
- **Health on the Equipment page:** status, trend and history of each battery and aircraft. The new Controllers tab lists model, serial number, firmware and app version.
- Images now carry a signed statement of where they were built. [Releasing a version](../docs/releasing.md) shows how to verify it.
- The first time you open the Equipment page after updating, health is worked out for all earlier flights. With many flights this can take a while.

## v4.13.0 — 2026-12-24

- **Encrypted DJI logs now need your own DJI API key.** The key of the original project is no longer included. If you import DJI logs (`.txt`), [get a key](../README.md#how-to-obtain-your-own-dji-developer-api-key) and enter it in Settings before or after updating. Flights you already have, CSV files and device uploads as CSV are not affected.
- The import says when a DJI API key is missing or was rejected.
- The 5 second pause between imported files is gone. It only protected the shared key.
- Each version is signed and has a GitHub Release.

## v4.12.0 — 2026-12-24

- GitHub builds each version. Installing and updating download the finished image, which takes a few minutes and no longer loads your server with a build.
- `./update.sh --build` still builds the new version on your own computer.

## v4.11.0 — 2026-12-24

- The version number is shown at the bottom of every page.
- `./update.sh` installs the newest version. It backs up the data first and goes back if the new version does not start.

## v4.10.0 — 2026-12-24

- Nearby aircraft received by ADS-B are shown on the map and in the replay.

## v4.9.0 — 2026-12-24

- External agents (MCP) are turned on and off in Settings, separately for each profile.

## v4.8.1 — 2026-12-24

- Browsers that kept the old tab icon now show the new one.

## v4.8.0 — 2026-12-24

- Reports page with ready-made reports. Create, change and save your own, and export them as CSV or print them.

## v4.7.0 — 2026-12-24

- Pilots stay listed after their flights are deleted, until you delete the pilot.
- The chat is hidden in new installs. Turn it on in Settings.

## v4.6.3 — 2026-12-24

- The remaining desktop and phone app code is gone from the web page.

## v4.6.2 — 2026-12-24

- Only the server version is built. The desktop and phone apps of the original project are no longer part of this version.

## v4.6.1 — 2026-12-24

- The original project's support links and supporter badge are removed.

## v4.6.0 — 2026-12-24

- The app is now called TAK UAS Log and has a new logo.

## v4.5.0 — 2026-12-24

- A switch in Settings hides the chat.

## v4.4.0 — 2026-12-24

- Equipment page with aircraft, batteries, payloads and their maintenance. Equipment can be added, edited, retired and given to an agency.

## v4.3.3 — 2026-12-24

- The source code link points to the main branch.

## v4.3.2 — 2026-12-24

- A link to this version's source code. The donation note is removed.

## v4.3.1 — 2026-12-24

- The support banner and the flight hour achievement bar are removed.

## v4.3.0 — 2026-12-24

- Pilots and agencies: give flights a pilot, filter by pilot or agency, and see flights, hours and distance for each.

## v4.2.1 — 2026-12-24

- Flights uploaded with a key no longer get the "Re-imported" tag.

## v4.2.0 — 2026-12-24

- Upload keys can be viewed again after they are created.

## v4.1.0 — 2026-12-24

- Flight controller apps can upload logs automatically with an upload key.

## v4.0.0 — 2026-12-20

- The Open DroneLog version that TAK UAS Log started from.
