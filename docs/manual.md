# TAK UAS Log User Manual

This manual is part of the app: **Settings → Docs** opens the edition that belongs to the installed version. The [newest edition](https://github.com/cfd2474/TAK_UAS_Log/blob/main/docs/manual.md) is on GitHub and can describe features that your version does not have yet.

---

## Table of Contents

- [Overview](#overview)
- [Getting Started](#getting-started)
- [Walkthrough](#walkthrough)
- [Worked Examples](#worked-examples)
- [Interface Layout](#interface-layout)
- [Importing Flight Logs](#importing-flight-logs)
- [Manual Flight Entry](#manual-flight-entry)
- [Profiles](#profiles)
- [Flight List and Selection](#flight-list-and-selection)
- [Filters and Search](#filters-and-search)
- [Tags System](#tags-system)
- [Flight Statistics](#flight-statistics)
- [Telemetry Charts](#telemetry-charts)
- [Flight Map and Replay](#flight-map-and-replay)
- [Overview Dashboard](#overview-dashboard)
- [Battery and Maintenance Tracking](#battery-and-maintenance-tracking)
- [Exporting Data](#exporting-data)
- [Settings](#settings)
- [Security Considerations (Web/Docker)](#security-considerations-webdocker)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Tips and Tricks](#tips-and-tricks)
- [Frequently Asked Questions](#frequently-asked-questions)
- [Troubleshooting](#troubleshooting)

---

## Overview

TAK UAS Log is a high-performance application for analyzing drone flight logs. It supports DJI flight logs (`.txt`), DroneDeploy Flight Recorder logs (`.log`/`.tsv`), Litchi CSV, Airdata CSV, and Open DroneLog CSV exports. All your data is stored in a database on your own server, without a cloud service or subscription. What the app does look up on the internet is listed under [Privacy](#privacy).

![Overview with totals, activity, pilots and charts](images/overview.webp)

### Key Capabilities

| Feature | Description |
|---------|-------------|
| **Unlimited Imports** | Import and manage as many flight logs as you need |
| **3D Visualization** | Interactive flight path visualization with replay |
| **Telemetry Analysis** | Comprehensive charts for all flight data |
| **Smart Tagging** | Automatic descriptive tags based on flight characteristics |
| **Advanced Filtering** | Powerful filtering, search, and sorting options |
| **Photo/Video Tracking** | Automatic detection and counting of media captures |
| **Battery Tracking** | Health monitoring and maintenance scheduling |
| **Manual Entry** | Record flights without log files |
| **Multiple Exports** | Export to CSV, JSON, GPX, and KML formats |
| **Full Backup** | Complete database backup and restore |
| **Profiles** | Multiple isolated profiles with optional password protection |

---

## Getting Started

### First Launch

When you first open TAK UAS Log, you will see an empty dashboard with the import section expanded. The application automatically detects whether you have existing flights and adjusts the interface accordingly.

### Importing Your First Flight

1. Click **Browse** or drag-and-drop flight log files onto the import area
2. Select supported DJI `.txt`, DroneDeploy `.log`/`.tsv`, or CSV flight-log files
3. Wait for processing (the app will decrypt DJI logs, which requires internet on first import)
4. Your flights appear in the sidebar list

> [!NOTE]
> DJI logs of version 13 and later are encrypted. To import them, enter your own [DJI API key](#dji-api-key) in Settings first. The server must be online during the first import of each log. After that, the key of that log is kept for offline use.

---

## Walkthrough

This takes you from an empty app to a complete flight record. Every step links to its full description.

### 1. Set up the app

An administrator does this once. Open **Settings** with the gear icon.

1. Choose your [units, theme, time format and language](#preferences). They apply to your browser only, so everyone can have their own.
2. If you import DJI `.txt` logs, enter a [DJI API key](#dji-api-key).
3. If other people can reach the app, protect the profile with a [password](#profile-password).
4. If you score the risk of flights, set the [FRAT risk levels](#frat-risk-levels).

### 2. Bring in flights

Use whichever way fits:

- **By hand:** drag log files onto the import area, or select **Browse**. See [Importing Flight Logs](#importing-flight-logs).
- **From the flight controller:** create a key under [Device uploads](#device-uploads) and enter it in the flight app. New flights then arrive by themselves.
- **From a folder:** an administrator can set up a [sync folder](#server-settings) on the server.
- **Without a log:** select **Manual Entry**. See [Manual Flight Entry](#manual-flight-entry).

A flight that is already there is skipped, so importing a file twice does no harm.

![Import area with the buttons Browse, Manual Entry and DJI Cloud](images/import.webp)

### 3. Complete the flight record

Select **Flights**, then a flight in the list. From top to bottom:

1. **Name:** select the pencil in the [title card](#title-card) and give the flight a name that you will find again.
2. **Pilot and crew:** check the pilot, and add [crew](#flight-crew) such as visual observers.
3. **[Mission type](#mission-type)** and **[flight authority](#flight-authority):** choose one of each.
4. **[FRAT score](#frat-score):** enter the total of your risk assessment, if you use one.
5. **[Notes](#flight-notes):** write down what the log cannot know.

[Example 1](#example-1-record-a-search-and-rescue-flight) shows a finished record.

### 4. Look at what happened

1. Select play on the map to [replay the flight](#flight-replay).
2. Drag across a [chart](#telemetry-charts) to zoom into a moment. All charts follow.
3. Select the weather button to see the [airport weather report](#weather-data) from the time of the flight.
4. Check [Health](#health) below the charts for weak battery cells and warnings.
5. If something was wrong with the equipment, select **Report a defect**. See [Defects](#defects).

### 5. Look after pilots and equipment

- **[Pilots](#pilots-page):** complete the pilots found in logs with their type, license number and expiry date, or import them from a CSV file.
- **[Equipment](#equipment-page):** give aircraft, batteries and payloads names, import your aircraft from a CSV file, and set when [maintenance](#maintenance-tracking) is due.
- **[Alerts](#alerts-page):** look here regularly. It lists open defects, maintenance that is due, health warnings, and expiring licenses and registrations.

### 6. Report and back up

- **[Reports](#reports-page):** choose a report and a period, then download it as CSV, print it or save it as PDF.
- **[HTML report](#html-report):** makes a printable record of single flights with the fields you choose.
- **[Backup](#data-management):** select **Backup Database** in Settings regularly and keep the file somewhere else.

---

## Worked Examples

The pilots, aircraft and flights in this manual are made up. Follow the steps with your own.

### Example 1: Record a Search and Rescue Flight

Dana Reyes flew Falcon 1 to look for a missing hiker. The controller has uploaded the log. Dana completes the record at the station:

1. Open **Flights** and select the new flight at the top of the list.
2. Select the pencil and enter `Missing hiker, Lookout Mountain`.
3. The log already names the pilot. Under **Crew**, add Sam Okafor as **Visual observer**. Kim Alvarez is not in the pilot list, so type the name and add it as **Payload operator**.
4. Set **Mission type** to **Incident** and **Flight authority** to **COA**.
5. Select **Add FRAT score** and enter `24`, "Second observer on the ridge, landing area cleared." and who approved it. The limits are 20 and 40, so the flight is marked **Medium**.
6. Under **Notes**, write "Searched the east slope along the trail. Hiker found at 10:26 near the second switchback and guided to the ground team." and select **Save**.
7. Add the tag `Search and rescue`, so that all such flights can be found with one filter.

The finished record:

![Finished flight record with title card, pilot and crew, mission type, authority, FRAT score and notes](images/flight-record.webp)

### Example 2: Report the COA Flights of a Month

**The totals:**

1. Open **Reports** and select **By flight authority**.
2. Set **Period** to **Last month**. The **COA** row shows the number of flights, the flight time, the distance and how many pilots and aircraft took part.
3. Select **Print / PDF**.

![Report by flight authority with rows for 107, COA, SGI and None](images/reports.webp)

**Every single flight:**

1. Open **Flights**, expand **Filters**, choose the month under **Date** and **COA** under the flight authority filter.
2. Select **Export filtered**, then **HTML Report**. It contains only the filtered flights.
3. Enter a title such as `COA flights, November 2026`, choose the fields that are required and select **Generate Report**.

### Example 3: Follow a Defect From Report to Repair

After the grass fire, Lee Novak finds a nick in a propeller of Heron 2.

1. On the page of that flight, Lee selects **Report a defect**, chooses Heron 2, enters `Nick in rear left propeller` and sets the severity to **Do not fly**.
2. Heron 2 is now marked **Do not fly** on the Equipment page, and Alerts shows a red warning.
3. When the parts are ordered, Lee opens the defect and adds an update with the stage **In repair**.
4. After the repair, the stage is **Needs a test flight**. After a good test flight it is **Closed**, and the alert disappears.
5. The history stays. The **Defects** report shows how many days it took.

![Defect window with its history and the fields for an update](images/defect-history.webp)

### Example 4: Replace Propellers Every 200 Flights

1. Open **Equipment**, scroll to **Aircraft Maintenance** and select **Add service**.
2. Enter `Propellers`, `200` flights and `365` days. Leave **Hours** empty. Whichever limit is reached first counts.
3. From 150 flights (75%) the aircraft is shown as **Due soon**, and from 200 as **Due**, both here and under Alerts.
4. After replacing them, select the aircraft and the service, enter a comment such as "All replaced" and select **Maintenance Done**. The count starts again for this aircraft only.

### Example 5: Add a Whole Team of Pilots

Select **Import CSV** on the Pilots page, download the template and fill it in. Opened as text, it looks like this:

```csv
"Name","Pilot ID","Agency","Pilot type (107, COA/COW or Other)","License number","Issue date (YYYY-MM-DD)","Expiry date (YYYY-MM-DD)","Notes"
Dana Reyes,P-101,Clear Creek Rescue,107,4100001,2025-05-09,2027-05-09,Night qualified
Lee Novak,P-201,Foothills Fire,COA/COW,COA-17,2025-11-24,2026-12-24,
```

To enter new expiry dates later, import a file with only the name, pilot ID, agency and the new date filled in. Empty cells change nothing.

### Example 6: Add a Whole Fleet of Aircraft

Select **Import CSV** on the Equipment page, download the template and fill it in. Opened as text, it looks like this:

```csv
"Name","Model","FAA registration number","Registration expires (YYYY-MM-DD)","Serial number"
Falcon 1,DJI Matrice 350 RTK,FA3DEMO001,2028-08-21,DEMO-M350-01
Heron 2,DJI Matrice 30T,FA3DEMO002,2029-03-19,DEMO-M30T-02
```

After registering them again, import a file with only the serial numbers and the new dates filled in. Empty cells change nothing.

### Example 7: Keep an Eye on a Weak Battery

1. Alerts shows a health warning for the battery DEMO-TB65-B: "Cells typically differ by 100 mV".
2. Open **Equipment** and scroll to **Health**. The same cell, number 7, is the weakest in most flights, so this is not a single bad reading.
3. Select **History** to see whether the difference grows from flight to flight.
4. Go back to **Alerts**, select the warning and then **Report a defect**, so that everyone knows. Choose **Do not fly** if it should stay on the ground.
5. When you dispose of the battery, select **Edit** and mark it as retired. Its past flights stay as they are.

### Example 8: Save a Filter You Use Often

1. Expand **Filters** and choose the tag `Search and rescue` and the agency `Clear Creek Rescue`.
2. Select **Save filter** and enter `Our rescues`.
3. From now on, choose **Our rescues** under **Saved**. The flight list and the Overview show only those flights.

---

## Interface Layout

The application is divided into three main areas:

![Flight page: sidebar with the flight list on the left, flight record, charts and map on the right](images/flight-page.webp)

### Left Sidebar

| Component | Function |
|-----------|----------|
| **Page buttons** | Switch between Flights, Overview, Alerts, Equipment, Pilots and Reports |
| **Import Section** | Drag-drop area and browse button (collapsible) |
| **Filters Section** | Date range, drone, battery, tags, and range filters (collapsible) |
| **Flight List** | All imported flights with selection, sorting, and search |

### Main Panel: Flights View

| Section | Content |
|---------|---------|
| **Title card** | Name, place and start of the flight, and what it was flown with |
| **Below it** | Pilot and crew, mission type, flight authority, FRAT score, notes and key figures |
| **Middle** | Telemetry charts and the interactive 3D flight map with replay controls |
| **Bottom** | Health, defects and all flight data |

#### Title Card

![Title card with name, place, start time, equipment and tags](images/title-card.webp)

- **Name:** at first the name of the uploaded log. Select the pencil to change it; Enter saves and Escape cancels.
- **Place:** the town nearest to the takeoff point, with its state or region. It is looked up in a list inside the app, so no position is sent anywhere. Near a city's edge, the nearest town can be a neighboring one. More than 30 km from any town, only the state or region is shown.
- **Kept warnings:** warnings that somebody [kept on the flight record](#keep-a-warning-on-the-flight-record), if there are any.
- **Flown with:** the aircraft, controller, batteries and payloads, each with its name, model, serial number and firmware, and the app that recorded the flight. Details that the log does not contain are left out.
- **Tags:** add or remove them here.

### Main Panel: Overview View

| Section | Content |
|---------|---------|
| **Statistics Cards** | Total flights, distance, time, and data points |
| **Activity Heatmap** | Calendar view of flight activity |
| **Charts** | Flights by drone, battery, duration, and time of day |
| **Cluster Map** | Geographic view of all flight locations with optional heatmap |
| **Battery Health** | Per-battery health indicators |
| **Top Flights** | Longest and furthest flights |

### On a Phone

The sidebar and the page take turns on the screen. The round button at the bottom right brings the sidebar back.

![Sidebar on a phone](images/phone.webp)

![Flight page on a phone](images/phone-flight.webp)

### Resizable Panels

- Drag the divider between sidebar and main panel to resize
- Drag the horizontal divider between charts and map to adjust the split
- Collapse the telemetry panel completely by dragging it to minimum width

---

## Importing Flight Logs

### Supported Formats

| Format | File Extension | Source |
|--------|----------------|--------|
| DJI Flight Logs | `.txt` | Modern DJI format from DJI Fly app |
| DroneDeploy Flight Recorder | `.log`, `.tsv` | Native tab-separated export from DroneDeploy |
| Litchi CSV | `.csv` | Exported from Litchi app |
| Airdata CSV | `.csv` | Exported from airdata.com (all unit settings supported) |
| Open DroneLog CSV | `.csv` | Exported from TAK UAS Log |
| External Parser Plugins | Depends on plugin | User-defined parsers configured via `parsers.json` |

DroneDeploy imports preserve available aircraft, battery, and controller metadata; battery capacity and current; gimbal, GPS, RC, camera, and mission-message telemetry. Unit suffixes are detected for meter/feet distances, mph/km/h/m/s speeds, Celsius/Fahrenheit temperatures, V/mV voltages, and A/mA currents before values are normalized to TAK UAS Log's storage units. Files with `.log` or `.tsv` extensions that do not contain a valid DroneDeploy Flight Recorder header are skipped as incompatible.

### Import Methods

| Method | Description |
|--------|-------------|
| **Drag and Drop** | Drag files directly onto the import area |
| **Browse Button** | Click **Browse** to open a file picker |
| **Device Uploads** | A flight controller app sends its logs by itself, see [Device uploads](#device-uploads) |
| **Multiple Files** | Select multiple files at once for batch import |
| **DJI Cloud** | Opens the web page of [Drone Cloud Sync](https://github.com/arpanghosh8453/Drone-Cloud-Sync), a separate program that downloads logs from DJI's cloud into a folder. It is not part of this app |
| **Folder Sync** | Import from a folder on the server with **Sync**, or on a schedule. An administrator sets this up, see [Server settings](#server-settings) |

### Sync Blacklist Behavior

When a file is deleted from a sync-imported workflow, its content hash is added to the sync blacklist so scheduled folder sync will skip that file in future runs.

You can manage these entries from **Settings → Manage blacklisted logs (count)**:

- View blacklisted entries with filename/presence status (when resolvable from the sync folder)
- Select one or more entries and clear only the selected items

You can also use manual import as an alternative blacklist removal for specific files:

- Import the file via **Browse** or **Drag and Drop**
- The app imports it and automatically removes that file hash from the sync blacklist in the same flow

This is useful when you want to re-allow and import a specific file immediately, without opening the blacklist manager.

### Duplicate Detection

The app automatically detects and prevents duplicate imports based on:

- Drone serial number
- Battery serial number
- Exact start time

> [!TIP]
> You can safely re-import files without creating duplicates. The app will skip any flights that already exist in your database.

### Customization Persistence

When you customize a flight (rename, add notes, change color, or add manual tags), those customizations are automatically saved in a persistent overlay keyed by the file's content hash. This means:

- If you delete a flight and re-import the same log file, your custom name, notes, color, and manual tags are automatically restored
- This works for both individual flight deletion and bulk "Clear Project Database" operations
- Manual-entry flights (which have no log file) are excluded from this feature
- Customizations are included in database backups and restored along with them

### Import Progress

During import, you will see:

- Current file being processed
- Progress counter (X of Y files)
- Any errors or warnings

---

## Manual Flight Entry

For flights where no log file is available (e.g., flights with other apps, flights before you started logging, or when logs were lost), you can manually create flight records.

### Accessing Manual Entry

Click the **Manual Entry** button in the Import section of the sidebar.

![Form for a flight without a log file](images/manual-entry.webp)

**Example:** for a 10-minute flight at 2:30 PM, enter `14:30:00` as takeoff time and `600` as duration.

### Required Information

| Field | Description |
|-------|-------------|
| **Flight Title** | Optional custom display name (defaults to Aircraft Name if left blank) |
| **Aircraft Name** | Name or model of the drone used |
| **Drone Serial** | Serial number of the aircraft |
| **Battery Serial** | Serial number of the battery used |
| **Date** | Flight date (calendar picker) |
| **Takeoff Time** | Local time as `HH:MM:SS`, in 24-hour format |
| **Duration** | Flight duration in seconds |
| **Home Latitude** | Takeoff location latitude (-90 to 90) |
| **Home Longitude** | Takeoff location longitude (-180 to 180) |

### Optional Information

| Field | Description |
|-------|-------------|
| **Total Distance** | Distance traveled (in current units) |
| **Max Altitude** | Maximum altitude reached (in current units) |
| **Notes** | Additional notes about the flight |

### After Creating a Manual Entry

- The flight is automatically tagged with "Manual Entry"
- Smart location tags (city, country, continent) are generated from the coordinates
- The flight appears in your flight list and overview statistics
- Manual entries can be exported, but since they have no telemetry data:
  - **CSV** exports contain a single row with home coordinates and metadata
  - **GPX** exports contain a waypoint at the home location
  - **KML** exports contain a point placemark at the home location

> [!NOTE]
> Manual entries have no telemetry data, so the charts panel will be empty and the map will show only the home location marker.

> [!TIP]
> In the Date picker, you can also type a date directly in `YYYY-MM-DD` format and click **Go** for faster navigation.

---

## Profiles

TAK UAS Log supports multiple named profiles. Each profile is a fully isolated environment with its own database, configuration, uploaded files, and sync folder. This is useful for separating data by pilot, drone fleet, client, or purpose.

![Profile menu with two profiles](images/profile-menu.webp)

### Creating a Profile

1. Click the **profile selector** dropdown in the header (next to the logo)
2. Click **New Profile**
3. Enter a profile name (letters, numbers, hyphens, and underscores)
4. Optionally enter a **password** to protect the profile
5. If a master password is configured (Docker/web), you'll also need to enter it
6. Click **Create**

### Switching Profiles

- Click the profile selector and choose the desired profile
- If the profile is password-protected (shown with a lock icon), you'll be prompted to enter the password
- Each browser tab maintains its own active profile (via tab-scoped storage), so you can have multiple tabs open on different profiles
- Session tokens use a hybrid strategy: `sessionStorage` for per-tab isolation plus `localStorage` as a persistent fallback, so sessions survive browser restarts without conflicting across tabs

### Deleting a Profile

1. Click the **trash icon** next to the profile name in the dropdown
2. If the profile is password-protected, enter the profile password
3. If a master password is configured, enter it as well
4. Confirm deletion

> [!WARNING]
> Deleting a profile permanently removes its entire database, including all flights, telemetry, tags, and settings. This cannot be undone.

### Password Protection

Any profile (including the default profile) can be protected with a password:

- **Set a password**: Go to **Settings → Profile Password** and enter a new password
- **Change a password**: Enter the current password and the new password in the same section
- **Remove a password**: Enter the current password and click **Remove Password**

Password details:
- Passwords are hashed with **argon2id** (industry-standard)
- In web/Docker mode, a successful login issues a **session token** (valid for 24 hours by default, configurable via `SESSION_TTL_HOURS` env var)
- When a session expires or becomes invalid, the app automatically clears the token and shows the login overlay
- **Lockout**: 5 consecutive failed password attempts lock the profile for 60 seconds
- Protected profiles show an amber **lock icon** in the profile selector dropdown

### Master Password (Web/Docker Only)

Administrators can set the `PROFILE_CREATION_PASS` environment variable to require a master password for creating or deleting profiles. This prevents unauthorized users from adding or removing profiles on shared instances.

```yaml
environment:
  - PROFILE_CREATION_PASS=your-secret-master-password
```

### Overview of All Profiles

On servers where an administrator has turned it on, the profile menu has **All profiles overview**. After you enter the master password, it shows combined totals and one row per profile, which opens to show the profile's drones. It is read-only. To turn it on, set `MANAGER_OVERVIEW=true` together with `PROFILE_CREATION_PASS`.

### Default Profile Password Bootstrap (Web/Docker Only)

Administrators can optionally set `DEFAULT_PROFILE_PASSWORD` to initialize a password for the `default` profile at startup.

```yaml
environment:
   - DEFAULT_PROFILE_PASSWORD=your-default-profile-password
```

Behavior details:
- Applied only when the `default` profile does **not** already have a password
- If a password is already set for `default`, startup **skips** initialization and logs that it was skipped
- If the env var is unset or set to an empty string (and no existing password is present), `default` remains unprotected

---

## Flight List and Selection

### Viewing Flights

The flight list displays all imported flights with the following information:

| Field | Description |
|-------|-------------|
| **Flight Name** | Editable display name |
| **Date and Time** | When the flight occurred |
| **Duration** | Total flight time |
| **Distance** | Total distance traveled |
| **Drone Model** | Aircraft used |
| **Tags** | Colored badges for categorization |

![Flight list with name, start, duration and distance](images/flight-list.webp)

### Selecting a Flight

- **Single Click** loads the flight data into charts and map
- Selected flight is highlighted with a colored border
- **Double-click** opens rename mode

### Renaming Flights

1. Double-click on a flight name, **OR**
2. Hover over a flight and click the edit icon
3. Type the new name
4. Press **Enter** to save or **Escape** to cancel

### Deleting Flights

1. Hover over a flight to reveal the delete button
2. Click the delete button
3. Confirm the deletion in the popup

> [!WARNING]
> Deleted flights cannot be recovered unless you have a database backup. However, custom flight names, notes, colors, and manual tags are preserved and will be automatically restored if the same log file is re-imported.

### Flight Notes

Type notes about a flight in the **Notes** field at the top of its page, up to 2,000 characters, and select **Save** (or press Ctrl+Enter). **Cancel** returns to the saved text.

- Until you save, the page shows **Not saved yet**. The text stays there while you look at other flights, but is lost when you reload or close the page.
- Everyone who uses the profile sees the notes. They are included in the CSV, JSON and HTML exports and can be shown in reports.
- To write notes without opening the flight, right-click it in the list and select **Add notes**.

### Mission Type

Record what a flight was for, above the notes on the flight page:

- Choose **Incident** or **Training**. It is saved at once.
- Choose **Other** to type your own, such as "Public event", and select **Save**. Types you entered on other flights are suggested. The limit is 200 characters.
- Choose **Not set** to remove it.

The mission type appears in the HTML report, in the **Flight log** report on the Reports page and in backups. Exported flight logs do not contain it. If you delete a flight and import its log again, the mission type returns.

### Flight Authority

Record the rules a flight was flown under, next to the mission type:

- Choose **107**, **91**, **COA**, **COW** or **SGI**. It is saved at once.
- Choose **Other** to type your own, and select **Save**. Texts you entered on other flights are suggested. The limit is 200 characters.
- Choose **None** if the flight had no authority. This is an answer of its own, unlike **Not set**, which means nobody has recorded it yet.

The flight authority appears in the HTML report, in the **Flight log** and **By flight authority** reports on the Reports page and in backups. Exported flight logs do not contain it. If you delete a flight and import its log again, the flight authority returns.

### FRAT Score

Record the result of a flight risk assessment (FRAT) that you did on your own form:

1. On the flight page, select **Add FRAT score**.
2. Enter the total score, a whole number from 0 to 1,000. A higher score means more risk.
3. Optionally, note what was done to lower the risk and who approved the flight.
4. Select **Save**. The app adds the date and time when the score was entered.

![FRAT score window with total, measures and approval](images/frat-dialog.webp)

> [!NOTE]
> A flight only appears in the app once its log is uploaded, so this is a record made afterwards. It does not stop a risky flight.

**Risk levels:** in **Settings**, under **FRAT risk levels**, enter from which score a flight counts as medium and as high risk. The limits apply to everyone who uses the profile.

- New scores are marked **Low** (green), **Medium** (amber) or **High** (red).
- Flights keep the level they got when they were scored, even if you change the limits later. Only entering a different score gives a new level and time.
- Scores entered before there were limits have no level. Open such a score and save it again to give it one.

The score appears in the HTML report, in the **Flight log** report on the Reports page and in backups. Exported flight logs do not contain it. If you delete a flight and import its log again, the score returns.

### Flight Crew

![Card with the pilot and two crew members](images/pilot-and-crew.webp)

The card below the title of a flight's page shows its pilot and crew, with each person's role, pilot ID and agency. To change the pilot, select **Set pilot**, or **Edit** if there is one.

To record who helped with a flight besides the pilot:

1. Open the flight and select **Add crew** in the card. If the flight already has crew, select **Edit** next to **Crew**.
2. Select people from the pilot list, or type the name of someone who is not in it. You can add up to 50 people.
3. Set each person's role: **Visual observer**, **Payload operator**, **Instructor** or **Other**.
4. Select **Save**.

![Crew window with two people and their roles](images/crew-dialog.webp)

- The crew appears on the flight page, in the HTML report, in the **By crew member** report and in backups. Exported flight logs do not contain it.
- The [Pilots page](#pilots-page) shows the crew flights and crew time of people from the pilot list. This time is never added to their flight time as a pilot.
- The pilot of a flight cannot be in its crew.
- If you delete a flight and import its log again, the crew returns.

### Context Menu Actions

Right-click on any flight in the list to access additional actions:

![Menu of a flight in the list](images/flight-menu.webp)

| Action | Description |
|--------|-------------|
| **Rename** | Edit the flight name |
| **Add notes** / **Edit notes** | Write or change the [notes](#flight-notes) of this flight |
| **Set pilot** | Choose who flew |
| **Edit Color** | Give the flight a color in the list, which you can filter and sort by |
| **Delete** | Remove the flight from the database |
| **Regenerate Smart Tags** | Re-apply automatic tags to this flight |
| **Generate FlyCard** | Create a shareable image with flight stats (disabled in Overview mode) |
| **Export** | Export this flight to CSV, JSON, GPX, or KML |

### Sorting Options

Click the sort dropdown to sort flights by:

| Option | Behavior |
|--------|----------|
| **Name** | Alphabetical order |
| **Date** | Newest or oldest first |
| **Duration** | Longest or shortest |
| **Distance** | Furthest or nearest |
| **Color** | Sorted by customized flight color |

Toggle ascending/descending with the arrow button.

---

## Filters and Search

### Accessing Filters

Click the **Filters** header in the sidebar to expand or collapse the filter section. Filters persist across sessions.

![Filters with ranges, date, search and the buttons for all filtered flights](images/filters.webp)

The gray box scrolls: agency, pilot, mission type, flight authority and the other filters are further down. **Set pilot for filtered** gives all flights that are listed the same pilot.

### Available Filters

#### Date Range

- Click the date button to open a calendar picker
- Select a start date (From) and end date (To)
- You can also type start and end dates directly using two `YYYY-MM-DD` input fields and click **Go**
- Clear with the X button

#### Drone Filter

- Multi-select dropdown showing all your drones
- Drones are listed with their display name and serial
- Selected drones appear at the top of the list

#### Battery Filter

- Multi-select dropdown showing all battery serials
- Batteries use custom names if you have renamed them
- Selected batteries appear at the top

#### Controller Filter

- Multi-select dropdown showing all remote controller serial numbers
- Filter flights by which RC was used
- Selected controllers appear at the top of the list

#### Crew Filter

- Appears once a flight has [crew](#flight-crew)
- Shows flights that any of the selected people helped with, or flights with **No crew**
- Someone from the pilot list and a typed name are separate entries, even with the same name

#### Mission Type Filter

- Appears once a flight has a [mission type](#mission-type)
- Shows flights of any of the selected types, or flights with **No mission type**

#### Flight Authority Filter

- Appears once a flight has a [flight authority](#flight-authority)
- Shows flights with any of the selected authorities. **None** and **Not set** are separate entries

#### Risk Level Filter

- Appears once a flight has a [FRAT score](#frat-score)
- Shows flights with the selected risk levels, with a score but no level, or with no FRAT score

#### Kept Warnings Filter

- Appears once a flight has a [kept warning](#keep-a-warning-on-the-flight-record)
- **Only flights with kept warnings** hides all other flights

#### Color Filter

- Dropdown to select customized assigned flight colors
- Filter flights that have been assigned a specific color

#### Tag Filter

- Multi-select dropdown with all available tags
- Type to search and filter tags
- Select multiple tags (flight may match ANY selected tag)

#### Range Filters

| Filter | Description |
|--------|-------------|
| **Duration Range** | Set minimum and maximum duration in minutes |
| **Altitude Range** | Filter by maximum altitude reached |
| **Distance Range** | Filter by total distance traveled |

> [!NOTE]
> Range filter units adapt to your preference setting (metric or imperial).

#### Map Area Filter

- Toggle "Filter by visible map area" in Overview
- Only shows flights with takeoff location within the current map view

#### Saved Filter Profiles

- Use the **Saved** dropdown to apply a previously saved filter preset
- Click **Save filter** to store the current scroll-box filter state (date, drone, battery, controller, agency, pilot, crew, mission type, flight authority, risk level, kept warnings, tags, color, duration, altitude, distance)
- If you save with an existing name, the preset is overwritten
- Presets can be deleted from the dropdown using inline confirmation
- **None** and the currently selected preset cannot be deleted
- When you manually change filters after applying a preset, selection automatically switches back to **None**
- Saved filter profiles are stored in the profile's database settings (not browser localStorage)

### Search

- Type in the search box to filter flights by name
- Search is case-insensitive
- Works in combination with other filters

### Filter Inversion

Click the **Invert** button to negate all filters. Instead of "show flights matching these criteria," it becomes "hide flights matching these criteria."

### Clearing Filters

- Click the X on individual filters to clear them
- Use the clear button on dropdowns to reset selections
- Date range has a dedicated clear button

---

## Tags System

### Automatic Tags (Smart Tags)

When enabled, the app automatically generates descriptive tags during import:

| Tag | Condition |
|-----|-----------|
| **Night Flight** | Flight occurred during nighttime hours |
| **High Speed** | Maximum speed exceeded threshold |
| **Cold Battery** | Battery temperature was low during flight |
| **Low Battery** | Minimum battery level dropped below threshold |
| **High Altitude** | Maximum altitude exceeded threshold |
| **Long Distance** | Total distance or distance from home exceeded threshold |
| **Country** | Reverse geocoded from takeoff coordinates |
| **Continent** | Reverse geocoded from takeoff coordinates |
| **Litchi** | Flight was imported from Litchi CSV |
| **Airdata** | Flight was imported from Airdata CSV |
| **DroneDeploy** | Flight was imported from a DroneDeploy Flight Recorder log |
| **Manual Entry** | Flight was created via manual entry (no log file) |

### Manual Tags

1. Select a flight to view its details
2. In the [title card](#title-card), click the **+** button next to existing tags
3. Type a new tag name or select from suggestions
4. Press **Enter** to add the tag

### Removing Tags

- Click the **X** on any tag badge to remove it
- Auto-generated tags show a special indicator to distinguish them from manual tags

### Managing Smart Tags in Settings

| Action | Description |
|--------|-------------|
| **Toggle Smart Tags** | Enable or disable automatic tagging for new imports |
| **Regenerate Smart Tags** | Re-apply automatic tags to all existing flights |
| **Remove Auto Tags** | Remove all auto-generated tags while preserving manual tags |

### Bulk Tag Operations

The sidebar provides two buttons for bulk tag management on filtered flights:

| Button | Description |
|--------|-------------|
| **Untag filtered** | Removes the currently selected tag filter(s) from all filtered flights. Requires at least one tag filter to be selected. Shows confirmation before proceeding. |
| **Bulk tag filtered** | Adds a manual tag to all filtered flights. Enter a tag name and press Enter or click the checkmark to apply. Supports autocomplete from existing tags. |

Both operations show a progress overlay while processing and automatically refresh the flight list when complete.

---

## Flight Statistics

When a flight is selected, the stats bar shows key metrics:

### Primary Statistics

| Metric | Description |
|--------|-------------|
| **Duration** | Total flight time |
| **Distance** | Total distance traveled |
| **Max Altitude** | Highest point reached |
| **Max Speed** | Fastest speed recorded |

### Additional Information

| Field | Description |
|-------|-------------|
| **Start Time** | When the flight began |
| **Drone Model** | Aircraft used |
| **RC Serial** | Remote controller serial number (displayed as a capsule when available) |
| **Battery** | Battery serial and health indicators |
| **Battery Capacity** | Battery life / capacity percentage (when available from flight log) |
| **Home Location** | Takeoff coordinates |
| **Photos** | Number of photo captures detected |
| **Videos** | Number of video recordings detected |

### Weather Data

Each flight keeps the airport weather report (METAR) that fits it best. The server adds it by itself after a log is uploaded or imported, or a flight is entered by hand. Click the **Weather** button to see it:

- Station, its distance from the takeoff point, and how long before or after takeoff it reported
- Flight category (VFR, MVFR, IFR or LIFR), worked out from cloud base and visibility
- Wind, gusts, visibility, clouds, temperature, dew point, humidity and pressure
- The original text of the report

![Weather window with an airport report](images/weather.webp)

**Which report:** the nearest station within 50 km that reported within an hour of takeoff, and its report closest to takeoff. Right after a flight, the server takes what is there and checks once more about an hour later, in case a closer report has come in. After that, the report no longer changes. Backups include it.

**When there is none:** the window shows an estimate, marked **Estimated, not a station report**. That happens at places without a station nearby, or while the report has not arrived yet. If the weather service does not answer, the server tries again later. Estimates are calculated for the area with wind at 10 m above ground, and are fetched from the Open-Meteo archive each time.

**Older flights** get their report too. The server works through them in the background, one every 30 seconds or so, newest first. With many flights this takes hours. A profile is covered once it has been opened since the server started.

> [!NOTE]
> A report describes the weather at the airport, which can differ from the takeoff site. Times are local time at the takeoff location. Cloud heights are above the station.

**What is sent:** for each flight, the server asks a public weather service for the reports in an area of at least 100 km across around the takeoff point, and gives the time. For flights older than 29 days, it also asks for up to 4 nearby stations by name. It sends no pilot, aircraft, serial number or exact position. The services are [aviationweather.gov](https://aviationweather.gov) (US National Weather Service) and, for older flights, the [archive of Iowa State University](https://mesonet.agron.iastate.edu). The server needs internet access for this. An estimate is fetched by your browser, which sends the takeoff position to Open-Meteo.

---

## Telemetry Charts

![Charts of height, battery, voltage and attitude](images/charts.webp)

### Available Charts

The telemetry panel displays synchronized charts:

| Chart | Data Shown |
|-------|------------|
| **Height / VPS** | Altitude and Visual Positioning System height |
| **Speed** | Ground speed over time |
| **Battery** | Battery percentage and voltage |
| **Cell Voltages** | Individual battery cell voltages (dynamic legend per cell) |
| **Attitude** | Pitch, roll, and yaw angles |
| **RC Signal** | Remote controller signal strength |
| **GPS Satellites** | Number of connected satellites |
| **RC Uplink/Downlink** | Signal quality metrics |
| **Distance to Home** | How far from takeoff point |
| **Velocity X/Y/Z** | Speed components in 3D space |
| **Battery Full Capacity** | Design capacity reported by the battery (mAh) |
| **Battery Remaining Capacity** | Remaining usable capacity (mAh) |

> [!NOTE]
> The Cell Voltages chart is only displayed when cell voltage data is available from the flight log. Not all DJI drones record per-cell voltages.

### Interacting with Charts

#### Zooming

| Action | Description |
|--------|-------------|
| **Drag to zoom** | Click and drag horizontally to zoom into a time range |
| **Reset zoom** | Click the reset button to show full flight |
| **Toggle drag zoom** | Click the zoom toggle to enable or disable drag zooming |

### Customizing Charts

You can customize which telemetry fields are displayed in each chart category:

1. Click the **x/y dropdown** in the top-left of the charts panel
2. In the dropdown, select or deselect fields (you can select upto 4 data types) for each chart category:
   - **Height & Altitude**: Height, Altitude, VPS Height
   - **Speed & Motion**: Speed, Velocity X/Y/Z
   - **Battery**: Battery Percent, Voltage, Cell Voltages
   - **Attitude**: Pitch, Roll, Yaw
   - **Signal**: RC Signal, Uplink, Downlink, GPS Satellites
   - **Distance**: Distance to Home

> [!TIP]
> Your chart configuration is automatically saved and will persist across sessions in the same device. 

> [!NOTE]
> Telemetry chart colors are profile-specific and can be customized independently per profile.

#### Synchronized Views

- All charts stay synchronized: zoom one, and they all zoom
- Hover shows values across all charts at that timestamp

#### Chart Sync with Map

- Enable **Sync with Map** to link chart position with map replay
- As you scrub through the flight replay, charts highlight the current position

---

### Health

Shows the condition of each battery and the aircraft during the flight.

- **Batteries:** the difference between the cells, the lowest voltage of every cell and how far each cell is from the average. The weakest cell is marked. *Typical cell difference* is the middle value of the flight; short peaks under load are shown as *Largest cell difference* and do not cause a warning.
- **Aircraft:** warnings that have a DJI code.

![Health of two batteries; cell 7 of the second is weak](images/flight-health.webp)

| Check | Caution | Warning |
|-------|---------|---------|
| Typical cell difference | 50 mV or more | 100 mV or more |
| Lowest cell | below 3.3 V | below 3.0 V |
| Battery fault reported by the aircraft | | always |

"No data" means the log has nothing to judge by.

### All Flight Data

Below the telemetry and map, choose a category and measurement to scroll through the full flight with the Y-axis fixed. Equipment & firmware shows component use across flights. Nearby aircraft shows recorded ADS-B observations when the flight includes them.

![All flight data with the voltage of a battery](images/flight-data.webp)

Select **Nearby aircraft · ADS-B** to list the aircraft with their closest distance:

![List of nearby aircraft](images/nearby-aircraft.webp)

## Flight Map and Replay

### Map Controls

#### View Options

| Control | Function |
|---------|----------|
| **3D Terrain** | Switch between 3D terrain and a flat map. Every flight opens in 3D |
| **Map Type** | Switch between Satellite, Topographic, and OpenStreetMap views |
| **Navigation Controls** | Zoom, rotation, and tilt buttons |
| **Reset** | Show the whole flight again |

In 3D, slopes are shaded so that gentle hills are easier to see. Ground heights come from `s3.amazonaws.com`; if your network blocks that address, the ground stays flat.

#### Display Options

| Option | Description |
|--------|-------------|
| **Color By** | Change how the flight path is colored (see below) |
| **Show Aircraft** | Toggle the 3D aircraft marker |
| **Show Media** | Display photo/video capture points on the path |
| **Trace path** | Draw the path only up to the current moment during a replay. The **End** marker stays at the landing point |
| **Tooltip** | Toggle hover information display |
| **Line Thickness** | Adjust flight path line width (1-5, default 3) |

All map display options are grouped in a collapsible settings panel. Click the settings gear to expand or collapse.

#### Color By Options

| Mode | Description |
|------|-------------|
| **Start to End** | Yellow to red gradient showing flight progress |
| **Height** | Color based on altitude (green = low, red = high) |
| **Height above ground** | The same, but measured from the ground directly below the aircraft. Gray where the ground height is unknown |
| **Speed** | Color based on velocity |
| **Dist. from Home** | Color based on distance from takeoff |
| **Battery %** | Red = low, green = full |
| **RC Uplink** / **RC Downlink** | Signal strength from the controller to the aircraft and back: red = 30% or less, green = 100%. Logs that do not tell them apart have **RC Signal** |
| **GPS Satellites** | Red = few, green = many |
| **Video Segment** | Highlights when video was recording |

A scale below the choice shows which values the colors stand for. Parts of the path without a signal reading for more than 5 seconds are gray. Point at the path to see the signal at that spot; with both directions, it is the weaker one. The choice is hidden while **Simplified** is on, as it is at first on phones and tablets.

![Path colored by the signal strength from the controller](images/path-colors.webp)

**Example:** in this flight the signal is strong at takeoff (green) and weak behind the ridge (red). Next time, a takeoff point with a clear view of the search area would help.

#### Height Above Ground

Flight logs only have the height above the takeoff point. Over hills, the aircraft can be much closer to the ground, or much higher above it. The app works out the height above the ground directly below the aircraft from the same terrain data that shapes the 3D map.

- It is shown below **Max Height**, in the height chart, when you point at the flight path or replay the flight, and as a path color. If you changed the charts before, select **Height above ground** in the chart's data menu.
- It is an estimate: terrain data is several meters off in places, and does not include buildings and trees. Do not use it to prove that a height limit was kept.
- Over the sea it is the height above sea level.
- It is worked out when you open a flight and is not saved, so exports, filters and reports do not have it. It is missing if `s3.amazonaws.com` is blocked or the log has no positions or heights.

### Flight Path

The flight path is displayed as a 3D ribbon following the GPS track:

| Marker | Meaning |
|--------|---------|
| **Green Pin** | Takeoff location (start) |
| **Red Pin** | Landing location (end) |
| **Home Point** | Registered home position |

### Flight Replay

![Replay with the aircraft, the camera cone and the values at that moment](images/replay.webp)

#### Playback Controls

| Control | Function |
|---------|----------|
| **Play/Pause** | Start or stop the replay animation |
| **Progress Slider** | Drag to scrub through the flight |
| **Speed Control** | Adjust playback speed (0.5x, 1x, 2x, 4x, 8x, 16x) |

#### During Replay

The 3D aircraft model follows the flight path at the correct altitude. Its arrow shows where the aircraft points.

The white cone shows where the camera points, which can differ from the aircraft. It gets shorter the further the camera is tilted. It is not the exact field of view. The cone is missing if the log has no gimbal heading. With several gimbals, the log has the heading of only one.

**Telemetry Overlay** shows real-time data:

- Height above ground
- Speed
- Battery level
- Distance from home
- Attitude (pitch/roll/yaw)
- Camera heading and tilt (0° is level, -90° straight down), and how far the camera is turned left or right of the aircraft

**RC Joystick Overlay** visualizes controller inputs:

- Left joystick: Throttle and Rudder
- Right joystick: Elevator and Aileron

**Flight Messages Overlay** shows in-flight tips and warnings during replay:

- When replay playback reaches a message timestamp, a toast notification appears at the bottom of the map
- Messages are color-coded by type: blue for tips, amber for warnings
- The overlay clears automatically after the message timestamp passes

### Flight Messages

When a flight contains in-flight tips, warnings recorded in the DJI log, or battery level warnings:

- A **chat-bubble icon** with a red count badge appears in the map panel header
- Click it to open the **Flight Messages Modal**, which shows a full list of messages with:
  - Clock time, in the time zone where the flight took off
  - Time into the flight
  - Message type (Tip or Warning)
  - Message text
- Messages are color-coded: blue for tips, amber/orange for warnings
- The modal is scrollable if there are many messages

![Flight messages with a tip and two warnings](images/flight-messages.webp)

> [!NOTE]
> Flight messages are only available for DJI logs that contain app tip/warn records. Not all flights will have messages.

---

## Overview Dashboard

Select **Overview** at the top of the sidebar.

### Statistics Summary

#### Primary Stats (Large Cards)

- Total Flights
- Total Distance
- Total Time
- Data Points
- Total Photos
- Total Videos

#### Secondary Stats (Smaller Cards)

- Max Altitude
- Max Distance from Home
- Average Distance per Flight
- Average Duration per Flight
- Average Speed

### Activity Heatmap

A calendar-style visualization showing flight activity:

- Darker colors indicate more flights on that day
- Hover to see exact count
- **Double-click** a day to filter the flight list to that date
- Adjust date range with the From/To pickers

### Breakdown Charts

Four charts showing flight distribution:

| Chart | Breakdown |
|-------|-----------|
| **Flights by Drone** | Which aircraft you fly most |
| **Flights by Battery** | Battery usage distribution |
| **Flights by Duration** | Short (<10min), Mid (10-20min), Long (>20min) |
| **Flights by Time of Day** | Radial polar chart showing flight counts by hour (local time estimated from takeoff longitude) |

### Flight Cluster Map

An interactive map showing all flight locations:

- Clusters group nearby flights
- Click a cluster to zoom in
- Click individual markers to select that flight
- Optional **heatmap layer** — toggle to visualize flight density as a heat overlay
- Map respects current sidebar filters

### Top Flights

Lists your record-setting flights:

| Category | Selection |
|----------|-----------|
| **Top 3 Longest** | By duration |
| **Top 3 Furthest** | By maximum distance from home |

Click any entry to load that flight.

---

## Battery and Maintenance Tracking

### Battery Health

The Overview shows health indicators for each battery, sorted by health percentage (lowest first):

- Health percentage based on voltage characteristics
- Battery cycle count (from DJI SmartBatteryStatic data when available, otherwise falls back to flight count)
- Usage statistics (flight count, total time)
- Inline renaming: click to give batteries friendly names

### Battery Capacity History

Track how each battery's full charge capacity changes over time:

- **Multi-select dropdown** lets you pick one or more batteries to plot
- Defaults to the most recently used battery (based on latest flight start time)
- Scatter points show the maximum reported full capacity per flight
- A smooth connecting line appears when a battery has more than one data point
- Y-axis starts at 250 mAh for consistent comparison; max adjusts dynamically
- Selected batteries are sorted to the top of the dropdown for quick access
- Legend at the bottom lists each selected battery series (scrollable if many)

### Battery Usage Timeline

View per-minute charge usage over time:

- Shows battery drain patterns
- Zoomable timeline
- Helps identify battery degradation

### Alerts page

**Alerts** lists everything in the profile that needs attention, most serious first. The button shows how many there are, in red when at least one is a warning. The page counts all flights, whatever the sidebar filters.

![Alerts page with defects, health, licenses and maintenance](images/alerts.webp)

| Reason | Warning (red) | Caution (amber) |
|--------|---------------|-----------------|
| **Defect** | Open and marked **Do not fly** | Any other open defect |
| **Maintenance** | A service or the general maintenance is due | Due soon: 75% of a limit is reached |
| **Health** | A battery or aircraft with the status Warning | Status Caution |
| **License** | Expired | Expires within 60 days |
| **Registration** | An aircraft's registration has expired | Expires within 60 days |

- Select a health alert to see the flights it comes from, report a defect, record maintenance, keep the warning on the flight record, or dismiss it. See [Deal with a health alert](#deal-with-a-health-alert).
- Select a defect to open it and add an update. Select maintenance that is due to record it. A license or registration takes you to the Pilots or Equipment page. These alerts cannot be dismissed. They disappear once their cause is resolved, such as when a defect is closed, maintenance is recorded or a new expiry date is entered.
- Every finding about an item has its own alert. It covers the item's latest 5 flights with health data, so it also goes away after 5 flights without that finding, or when the item is marked as retired.
- Retired equipment gives no alerts. Both batteries of a pair share their maintenance alerts.
- Alerts are only shown in the app. No e-mail or other message is sent.

#### Deal with a health alert

![Window of a health alert with the flight, a note and the button Dismiss](images/alert-dialog.webp)

- **Found in** lists the flights with this finding. Select one to open it.
- **Report a defect** is for something that still has to be looked at or repaired. The item, flight, date and text are filled in. The health alert goes away, and the [defect](#defects) stays under Alerts until it is closed.
- **Record maintenance** is for work that is already done. Choose the service and the date. The counters of that service restart, as when [recording maintenance](#recording-maintenance) on the Equipment page, and the health alert goes away.
- **Dismiss** removes the alert for these flights. You can say why and who decided it. The alert comes back when a later flight has the same finding.
- **Keep on flight record** also removes the alert, and marks its flights with the warning, your note and your name. See [Keep a warning on the flight record](#keep-a-warning-on-the-flight-record).
- **Don't alert for this message again** turns off one kind of message for all equipment in the profile. It is offered for messages from the aircraft that have a DJI code, not for battery measurements.
- All of these also change the status under Health on the Equipment page. The flight page and the item's **History** always keep what was recorded.

Below the alerts:

- **Handled** lists what was done about each alert, when, by whom and why. Select a defect to open it. **Undo** brings the alert back while the finding is still among the latest 5 flights. The defect or maintenance entry stays, but the mark on a flight is removed.
- **Messages without alerts** lists the messages that are turned off. **Alert again** turns one back on.

These messages describe the situation and not the condition of the aircraft, so they are off from the start:

| Message | DJI code |
|---------|----------|
| Area under aircraft unsuitable for landing | `0x1F200000`, also written `522190848` |
| Gimbal pitch axis endpoint reached | `0x1D050002` |
| Aircraft on moving platform | `0x161000A4` |
| Aircraft pitch angle too large. This one cannot be turned on | `0x16100015` |

#### Keep a warning on the flight record

![Title card of a flight with a kept warning, its note and the name](images/kept-warning.webp)

Use this when a warning should stay visible with the flight, for example because it explains an incident.

1. Select the alert on the Alerts page.
2. Enter a note and your name, if you like.
3. Select **Keep on flight record**.

- The flight shows it at the top under **Kept warnings**, whatever happens in later flights. If the alert was found in several flights, all of them are marked.
- **Remove** next to it takes the mark away from all these flights. The alert comes back if the finding is still among the latest 5 flights.
- To list marked flights, check [**Only flights with kept warnings**](#kept-warnings-filter) in the filters.
- The **Flight log** on the [Reports page](#reports-page) and the HTML report have a **Kept warnings** field.

Dismissed alerts and the messages that are turned off belong to the profile and are in its backups. A dismissal or kept warning stays with its flight when the flight is deleted and its log is imported again.

### Equipment page

**Equipment**, next to Overview, lists the profile's aircraft, batteries, payloads and controllers with their agency, flights, flight time, distance, last flight and maintenance status. Aircraft, batteries and controllers also show the latest firmware, and controllers the app they last flew with. The page counts all flights, whatever the sidebar filters.

![Equipment page with three aircraft](images/equipment.webp)

- Equipment appears by itself when a flight log contains its serial number. Payloads are parts such as cameras and gimbals; not every log names them.
- Select **Add equipment** for something that has not flown yet. Its flights are linked by serial number.
- Select **Edit** to set the name, model, agency and notes. If you leave the agency empty, the agency of the first pilot who flew with the item is shown in italics.
- For an aircraft, **Edit** also has its **FAA registration number** and the date the **registration expires**. The list shows both. The date is shown in amber within 60 days and in red once it has passed, and [Alerts](#alerts-page) lists it. The registration is still valid on the date itself. The app does not check the number with the FAA. Backups include both.
- Mark equipment as retired when it is no longer used. It moves to the bottom of the list and no longer needs maintenance. In the rest of the app its name shows `[X]`.
- Only equipment without flights can be deleted.
- Controllers have no maintenance limits.

**Import CSV**, on the list of aircraft, adds or completes many aircraft at once:

![Window for importing aircraft](images/aircraft-import.webp)

[Example 6](#example-6-add-a-whole-fleet-of-aircraft) shows a filled-in file.

1. Select **Download template** and fill in one aircraft per row: name, model, FAA registration number, the date the registration expires, and serial number. Only the serial number is required. Write dates as `YYYY-MM-DD`. If your spreadsheet changes them to another style, day and month are read in the order of the date format in Settings.
2. Save the file as CSV and select **Choose CSV file**. The window shows which aircraft are new and which will be updated. Nothing is saved yet.
3. Select **Import**. If a row has a problem, nothing is imported and the window names the row.

A row belongs to a listed aircraft when the serial number matches; capital and small letters make no difference. Filled cells replace what is listed; empty cells change nothing.

Everything else fills in by itself once a flight log with the same serial number arrives: flights, flight time, distance, last flight, firmware, and the agency of the first pilot who flew it. Enter the serial number exactly as the aircraft reports it, or its flights appear as a second aircraft.

**Health** shows the condition of each battery and aircraft, based on its latest 5 flights with health data. The status is the worst one of these flights, with the same limits as [Health](#health) in a flight. Findings that were [dismissed or turned off](#deal-with-a-health-alert) do not count.

![Health of all batteries and aircraft](images/equipment-health.webp)

- **Batteries:** the average *typical cell difference*, the lowest cell voltage, and the cell that was weakest most often. *Trend* compares the cell difference with the 5 flights before; it needs at least 3 flights on each side, and changes under 5 mV count as steady. Capacity and cycles come from the latest flight that reports them.
- **Aircraft:** the number of warnings with a DJI code, and the latest one.
- Select **History** to see every flight of the item. Select a flight to open it.
- A warning that does not say which battery it means counts for all batteries of that flight. If the log does not name any battery, it counts for the aircraft.

### Defects

Record what is wrong with an aircraft, battery, payload or controller, and what was done about it. **Defects** is on the Equipment page and, below Health, on the page of each flight.

![List of open defects](images/defects.webp)

- Select **Report a defect** and enter what is wrong, when it was noticed and how serious it is. Choosing a flight fills in its date. On a flight's page, the flight is already chosen.
- Select a defect to see its history and to add an update. The stages are **Reported**, **In repair**, **Needs a test flight** and **Closed**.
- **Written by** is typed in, because people who share a profile are not told apart.
- Equipment with open defects is marked in the list. **Do not fly** is shown in red. It is a reminder: the app cannot stop a flight.
- Closed defects are hidden on the Equipment page until you select **Show closed**.
- **Correct** changes the title, date or flight. Entries in the history cannot be changed.
- Defects stay when their flight is deleted, and are linked to it again when the same log is imported again. Backups include them.

### Pilots page

**Pilots** lists the profile's pilots with their agency, pilot type, license, notes, flights, flight time, distance and last flight. The page counts all flights, whatever the sidebar filters.

![Pilots page with license dates and recent flying](images/pilots.webp)

- Pilots appear by themselves when a flight log names them. Select **Add pilot** to add one yourself.
- Select **Edit** to set the agency, name, pilot ID, pilot type (**Part 107**, **COA/COW** or **Other**), license number, issue and expiry date, and notes. A changed name, pilot ID or agency shows on all the pilot's flights.
- If a flight app still sends the details from before a change, its flights go to the corrected pilot. Agency, name and pilot ID all have to be as they were, because an ID alone may belong to somebody else by now. This works for changes made since version 4.35.0.
- Only pilots without flights can be deleted. First give their flights to another pilot, and remove them from every crew.
- **Crew flights** and **Crew time** count the flights a pilot helped with as [crew](#flight-crew). They are not part of the flights and flight time.
- Pilot type, license details and notes are only shown on this page. [Alerts](#alerts-page) also shows a pilot's name and expiry date when a license is about to expire or has expired. Flights, exports, reports and the list for [flight apps](#device-uploads) do not contain them. Backups do, so keep those safe.

![Form with the details of a pilot](images/pilot-form.webp)

**License expiry:** enter the date to renew by. For Part 107, whose certificate itself does not expire, that is the date the next recurrent training is due. Dates within 60 days are shown in amber and past ones in red, and the top of the page counts both. A license is still valid on its expiry date.

**Recent flying:** choose the last 30, 60, 90 or 365 days to see each pilot's flights, flight time and night flights in that period.

- A flight counts as a night flight when it took off or landed between the end of evening civil twilight and the start of morning civil twilight, worked out for the takeoff location and date. This is stricter than the **Night Flight** tag, which goes by the clock.
- `(?)` marks pilots with flights that have no takeoff location, so day and night cannot be told apart. They are not counted as night flights.
- The figures only cover flights in this profile. They do not decide whether a pilot meets a rule.

**Import CSV** adds or completes many pilots at once:

![Window for importing pilots](images/pilot-import.webp)

[Example 5](#example-5-add-a-whole-team-of-pilots) shows a filled-in file.

1. Select **Download template** and fill in one pilot per row. A name or a pilot ID is required. The pilot type is `107`, `COA/COW` or `Other`. Write dates as `YYYY-MM-DD`. If your spreadsheet changes them to another style, day and month are read in the order of the date format in Settings.
2. Save the file as CSV and select **Choose CSV file**. The window shows which pilots are new and which will be updated, with their license dates. Nothing is saved yet.
3. Select **Import**. If a row has a problem, nothing is imported and the window names the row.

A row belongs to a listed pilot when the agency and pilot ID match, or, when neither has an ID, when the agency and name match. Filled cells replace what is listed; empty cells change nothing.

**Find duplicates** lists records that may be the same person and makes one pilot of two. The number in brackets is how many pairs were found.

![Window for comparing two pilot records](images/pilot-merge.webp)

1. Select **Find duplicates**. Listed are pairs with the same name, pilot ID or license number, or with a similar name, such as "D. Reyes" and "Dana Reyes" in the same agency.
2. Select **Compare** next to a pair. For any other two records, choose them under **Compare two other pilots**.
3. Choose the right value for each detail, or enter it at **Other**. Where the records differ, nothing is chosen for you; a value that only one of them has is preselected. If the license numbers differ, the dates are left open too, because they may belong to the other license. Notes can be kept from both.
4. Select **Merge**. The merged pilot has the flights and crew entries of both, and saved reports and filters follow. This cannot be undone.

- Later uploads with the old details of either record go to the merged pilot. Importing a backup from before the merge does not bring the other record back.
- Two pilots who took part in the same flight, as pilot and crew or both as crew, are not listed and cannot be merged, because they are two people. If that is wrong, correct the crew of the flight first.
- Pairs that are different people stay in the list. Nothing happens to them unless you merge them.

### Reports page

**Reports**, next to Pilots, has ready-made reports: monthly and annual stats, by aircraft, pilot, crew member, agency, battery, payload, mission type, flight authority and risk level, a flight log, maintenance done, maintenance status and defects.

- Choose a report, then a **Period**: a preset, or **Custom** with a first and last day. Reports count all flights in the period, whatever the sidebar filters.
- A flight belongs to the day it was where it took off. Flights without a date are only included in **All time**.
- Select a column title to sort. Exports use the same order.
- **Download CSV** gives plain numbers, with the unit in the column title and time in hours. The total is left out so a spreadsheet can add up the column.
- **Print / PDF** opens the browser's print window, where you can also save the report as a PDF.
- A flight with two batteries or payloads is listed under each of them, but counted once in the total.
- **By crew member** lists everyone who helped with a flight, with their roles. A flight with several crew members is listed under each of them, but counted once in the total. **By pilot** also shows each pilot's crew flights and crew time, which are never part of the pilot's own flight time.
- **By risk level** uses the level each flight got when its FRAT score was entered. Flights without a level or score have their own rows.
- **Defects** lists the defects noticed in the period as they stand now, with the day they were closed and how many days they were or have been open.
- Pilots and equipment without flights in the period are listed with zeros. Retired equipment is left out unless it flew.
- With **Hide serial numbers** on, exports hide them too.

#### Your own reports

- **New report** starts from scratch. **Modify** on a ready-made report saves your version as a new report and leaves the original as it is.
- Choose a name, the type of report, the period, the columns and their order, and optionally only some agencies, pilots or aircraft.
- A new or edited report takes over the period and sort order that are on screen. Changing them later without saving does not change the report.
- With a filter, pilots and equipment without matching flights are left out. Maintenance and defect reports can only be filtered by the agency of the equipment. **Maintenance status** has one row for each item and service; without the **Service** column, it has one row for each item, with its most urgent service.
- Saved reports belong to the profile: everyone who uses it can see, change and delete them, and backups include them.

![Report editor with name, type, period, columns and filters](images/report-editor.webp)

### Maintenance Tracking

Set up maintenance reminders for batteries, aircraft and payloads.

![Maintenance of batteries, aircraft and payloads](images/maintenance.webp)

#### Setting Thresholds

1. Open **Equipment** and scroll to the Maintenance section
2. Under batteries, aircraft or payloads, set thresholds for:
   - Flight count (e.g., "every 50 flights")
   - Flight time (e.g., "every 10 hours")
   - Days since the last maintenance
3. Click **Apply Thresholds**. The thresholds are saved for everyone who uses the profile

These thresholds are for **General maintenance**, which all equipment has.

#### Services With Their Own Interval

Propellers, motors or a firmware check rarely follow the same interval. Give each its own:

1. Under batteries, aircraft or payloads, select **Add service**
2. Enter a name and at least one limit: flights, flight hours or days. Leave the others empty. The service is due at whichever limit comes first
3. Select **Save**. The service applies to all equipment of that type, for everyone who uses the profile

![Window for a new service: motors, every 200 flights or 365 days](images/service-dialog.webp)

- Each service counts on its own. Recording new propellers does not reset the general maintenance or any other service.
- A service that was never recorded for an item counts from the item's first flight. If it was done before you added it, record it with its date.
- General maintenance counts its days only after it was recorded once.
- **Edit** changes the name, also in the history, and the limits. Deleting a service keeps its entries in the history.
- The Equipment list shows the status of the most urgent service; point at it to see which one. The Alerts page lists every service that is due.

#### Progress Indicators

| Color | Status |
|-------|--------|
| **Green** | Good, plenty of headroom |
| **Yellow** | Approaching threshold |
| **Orange** | Near threshold |
| **Red** | Exceeded, maintenance recommended |

#### Recording Maintenance

1. Select the item and, if the type has services, choose the one that was done
2. Add a comment if you like, and select a date (defaults to today)
3. Click **Maintenance Done**. The counters of that service restart after that date

**Maintenance history** lists all entries of the item with their service.

---

## Exporting Data

### Single Flight Export

With a flight selected, use the **Export** dropdown in the stats bar:

| Format | Description |
|--------|-------------|
| **CSV** | Spreadsheet-compatible with all telemetry data |
| **JSON** | Structured data including flight metadata |
| **GPX** | GPS track for mapping applications |
| **KML** | Google Earth compatible flight path |

### FlyCard Generator

Create shareable social media images from your flights:

1. **Right-click** on any flight in the list (must be in Flights view, not Overview)
2. Select **Generate FlyCard** from the context menu
3. The app will load the flight and capture the current map view
4. A preview modal shows the generated 1080x1080 image with:
   - Map background with your flight path
   - Semi-transparent dark overlay for readability
   - Flight stats (distance, max altitude, duration, max speed)
   - Aircraft name
   - App branding with logo
5. Click **Download** to save the image

> [!TIP]
> Position and zoom the map before generating for the best composition. The FlyCard captures exactly what you see on screen.

> [!NOTE]
> The Generate FlyCard option is disabled (grayed out) when in Overview mode. Switch to Flights view to enable it.

### Bulk Export

From the flight list, you can export all filtered flights:

1. Apply desired filters
2. Click the export button in the flight list header
3. Choose format
4. Files are packaged into a ZIP archive

### HTML Report

Generate a configurable, print-ready flight regulation report:

1. From the bulk export dropdown, select **HTML Report**
2. In the modal, set:
   - **Document Title** (default: "Flight Regulation Report")
   - **Pilot Name** (remembered for future sessions)
3. Select which field groups to include:
   - General Info, Equipment, Flight Stats, Battery, Weather, Media
4. Click **Generate Report** to save the HTML file

![Window for the HTML report with all fields](images/html-report.webp)

The generated report features:
- A4-width layout optimized for printing
- Flights grouped by day with subtotals and a grand total
- Dates and times in the time zone where each flight took off
- Weather data for each flight (if available), with its source: the airport report, or an estimate

> [!TIP]
> The HTML report is print-ready. Open it in any browser and press **Ctrl+P** (or Cmd+P on Mac) to print or save as PDF.

### Export Contents

#### CSV and JSON Exports Include:

- Timestamp data
- GPS coordinates (latitude, longitude, altitude)
- All telemetry values
- Flight metadata and messages. CSV keeps flight-level information in the first row and extended samples in dedicated columns, including RTK, wind, and ADS-B when recorded. Earlier CSV exports can still be imported.

#### GPX and KML Exports Include:

- GPS track with timestamps
- Altitude data
- Compatible with Google Earth and other mapping apps

#### Manual Entry Exports

Since manual entries have no telemetry data, exports are handled specially:

- **CSV**: Contains a single row with home coordinates and all available metadata
- **JSON**: Contains flight metadata (no telemetry arrays)
- **GPX**: Contains a waypoint at the takeoff location
- **KML**: Contains a point placemark at the takeoff location

---

## Settings

Open Settings with the **gear icon** in the header.

![Settings window](images/settings.webp)

| Applies to | Settings |
|------------|----------|
| **Your browser only** | Units, theme, time format, language, number and date format, hidden serial numbers |
| **Everyone who uses the profile** | Show chat, smart tags and their types, profile password, FRAT risk levels, external agents, device uploads, ADS-B collection |
| **All profiles on the server** | DJI API key |

### Preferences

#### Units

Choose **All Metric** or **All Imperial**, or set distance, speed, altitude and temperature one by one. The button then shows **Mixed**. This only changes how values are shown, not what is stored.

#### Theme

| Option | Behavior |
|--------|----------|
| **System** | Follows your computer or phone (default) |
| **Dark** | Dark interface |
| **Light** | Light interface |

#### Time Format

**12-hour** (2:30 PM, default) or **24-hour** (14:30). It applies everywhere, including HTML reports.

#### Language

The app is available in Chinese, Dutch, English, French, German, Hungarian, Italian, Japanese, Korean, Polish, Brazilian Portuguese, Russian, Spanish and Turkish. This manual is in English only.

#### Format

- **Numbers:** which characters separate thousands and decimals, such as `1,234.56` or `1.234,56`.
- **Dates:** the order of day, month and year. The CSV import of pilots also uses it to read dates such as `03/04/2026`.

#### Hide Serial Numbers

Shows `*****` instead of serial numbers. This is useful for screenshots and screen sharing. It hides them in this browser only; it is not a protection against other users.

### Show Chat

Shows the **Chat** button to everyone who uses the profile. It is off in new installs and new profiles. See [Flight chat](#flight-chat).

### Smart Tags

| Action | Description |
|--------|-------------|
| **Switch** | Turn automatic tags for new imports on or off. On by default |
| **Tag types to apply** | Choose which kinds of automatic tags are used |
| **Regenerate** | Work out the automatic tags of all existing flights again |
| **Remove** | Delete all automatic tags. Tags you added yourself stay |

See [Tags System](#tags-system) for what the tags mean.

### Profile Password

Protects the profile that is open now. Anyone who switches to it has to enter the password.

| State | Available Actions |
|-------|-------------------|
| **No password** | Enter a new password of at least 4 characters twice, then select **Set Password** |
| **Password is set** | Enter the current password, then select **Change Password** or **Remove Password** |

Setting, changing or removing a password disconnects all [external agents](#external-agents) of the profile. [Device uploads](#device-uploads) keep working.

> [!WARNING]
> A forgotten password cannot be looked up or reset in the app. Keep it in a safe place.

### FRAT Risk Levels

Enter from which score a flight counts as **medium** and as **high** risk, or leave both empty for no levels. High must be greater than medium. Existing scores keep the level they got when they were entered. See [FRAT Score](#frat-score).

![FRAT risk levels with medium from 20 and high from 40](images/frat-limits.webp)

**Example:** with **20** and **40**, a score of 11 is low, 24 is medium and 42 is high.

### External Agents

Lets an AI program such as Claude Code or Codex read the flights of this profile and answer questions about them. It cannot change anything.

![External agents in Settings](images/external-agents.webp)

1. Turn on **Allow external agents**. It is off by default.
2. Enter a name for the connection and select **Generate token**.
3. Copy the token at once. It is shown only once and expires after 90 days.
4. Open **Client configuration** and copy the text for your program.

A profile can have 10 connections. **Revoke** ends one of them. While the switch is off, connections stay in the list but do not work. The [guide for external agents](mcp.md) has the technical details.

### Device Uploads

Lets a flight controller app, such as ATAKPilot2, send its logs to this profile by itself.

![Device uploads with the endpoint and two keys](images/device-uploads.webp)

1. Enter a name for the device and select **Create key**.
2. Copy the **Upload endpoint** and the key into the flight app.
3. Once the app has connected, the key shows when it was last used. Uploads, connection tests and downloads of the pilot list all count.

- A key can add flights and download the profile's pilot list: name, agency and pilot ID, without license details or notes. It cannot read, change or delete anything else.
- A flight app that supports the pilot list lets you choose the pilot instead of typing the name, so it is spelled the same everywhere.
- Use one key per device. If a device is lost, **Revoke** its key and the others keep working. A profile can have 20 keys.
- **View** shows a key again. Everyone who can open the profile can do this.
- Deleting the profile ends its keys. Changing the profile password does not.

App developers find the technical description in the [upload guide](upload-api.md).

### DJI API Key

Needed to import encrypted DJI logs (version 13 and later). Everything else works without it. No key is included; the [README](../README.md#how-to-obtain-your-own-dji-developer-api-key) explains how to get one from DJI for free.

- One key serves all profiles. It can only be changed in the **Default** profile.
- **No API key configured** means that encrypted DJI logs are skipped. Point at **Personal** and select **Remove** to delete the key.
- An administrator can set it on the server with `DJI_API_KEY` instead.

### Need Help?

**Docs** opens this manual. **Issues** opens the list of reported problems on GitHub.

### App Version

Shows the installed version. It is also at the bottom of every page, where it links to the release notes.

When a newer version has been published, the bottom of the page also shows **Update available** with its number. It is only a notice: an administrator updates the server. While the app is in use, the server asks GitHub at most every 6 hours, so the notice can take that long to appear. Without internet access, no notice appears.

### Collect ADS-B Data From Logs

Records nearby aircraft that the drone's receiver reported, for all new imports of the profile. It is on by default. If you turn it off, aircraft that were recorded earlier stay. If the switch cannot be changed, an administrator has fixed it on the server with `COLLECT_ADB_B_DATA`.

### Data Management

| Action | Description |
|--------|-------------|
| **Backup Database** | Saves the profile that is open now to a `.backup` file: flights with all recorded data, names, tags, notes, crew, mission types, flight authorities, FRAT scores, pilots, equipment, maintenance, defects, dismissed alerts and kept warnings, weather reports and settings |
| **Import Backup** | Adds the content of a backup to the profile that is open now. Flights that are in both are replaced by those of the backup. **Flights that are not in the backup stay** |
| **Clear Project Database** | Deletes all flights of the profile, after asking. Names, notes, colors, manual tags, crew, mission types, flight authorities and FRAT scores return when the same logs are imported again |
| **Manage blacklisted logs** | Lists logs that folder sync skips because you deleted their flight, and lets you allow them again. See [Sync Blacklist Behavior](#sync-blacklist-behavior) |

Not in a backup: other profiles, passwords, the DJI API key, device upload keys, external agent connections, chat conversations and the original log files. To save everything, an administrator has to back up the whole data folder of the server.

> [!IMPORTANT]
> A backup contains pilots' license details and flight positions. Keep it as safe as the app itself. It can be imported on any server with the same or a newer version.

### Flight Chat

With **Show chat** on, **Chat** answers questions about the flights of the profile, such as "Which battery had the most low-voltage warnings this year?". It only reads data.

1. Open **Chat** and select **Connection**.
2. Choose OpenAI or another compatible provider and enter your API key there. The provider charges you for use.
3. Select **Load models**, choose a model, then **Test connection** and save.

> [!NOTE]
> Your questions and the flight data needed to answer them are sent to the provider you choose. Check important figures yourself, because answers can be wrong.

The connection and conversations are shared by everyone who uses the profile. The [chat guide](chat.md) has more.

### Server Settings

These are not in the Settings window. An administrator sets them on the server, in `docker-compose.yml` or in the tool that installed the app. They take effect after a restart.

| Setting | Meaning |
|---------|---------|
| `DJI_API_KEY` | DJI API key for all profiles |
| `SYNC_LOGS_PATH` | Folder in the container from which **Sync** imports logs. Each further profile has a folder of its own in it |
| `SYNC_INTERVAL` | When to sync automatically, such as `0 0 */8 * * *` for every 8 hours. Without it, sync only runs when someone selects **Sync** |
| `KEEP_UPLOADED_FILES` | Keep a copy of every uploaded log on the server. On by default; `false` turns it off |
| `COLLECT_ADB_B_DATA` | Fixes ADS-B collection to `true` or `false` for every profile |
| `PROFILE_CREATION_PASS` | Master password that is needed to create or delete profiles |
| `MANAGER_OVERVIEW` | `true` offers the [overview of all profiles](#overview-of-all-profiles). Needs the master password |
| `DEFAULT_PROFILE_PASSWORD` | First password of the Default profile |
| `SESSION_TTL_HOURS` | How long a login lasts. 24 hours by default |
| `ODL_MCP_ENABLED` | `true` allows external agents in profiles where nobody has used the switch |
| `ODL_MCP_PUBLIC_URL` | Address of the agent connection that Settings shows, ending in `/mcp` |
| `CHAT_ALLOW_PRIVATE_PROVIDERS` | `true` allows chat to use an AI model in your own network |

The [README](../README.md#environment-variables) describes them in detail.

---

## Security Considerations (Web/Docker)

> [!WARNING]
> TAK UAS Log does **not** include built-in TLS/HTTPS. If you expose your Docker instance to the internet, passwords and session tokens will be transmitted in **plaintext** over HTTP.

### Recommendations for internet-facing deployments

1. **Always use a reverse proxy** (Nginx, Caddy, Traefik) with TLS termination in front of the container
2. **Do not expose port 80** directly to the public internet
3. Set `PROFILE_CREATION_PASS` to prevent unauthorized profile creation/deletion
4. Optionally set `DEFAULT_PROFILE_PASSWORD` to avoid leaving the `default` profile unprotected on first startup

### Current security limitations

| Area | Limitation |
|------|------------|
| **Transport** | No built-in TLS — passwords and tokens sent in plaintext without a reverse proxy |
| **Sessions** | In-memory only; server restart invalidates all active sessions |
| **Rate limiting** | Per-profile lockout (5 attempts / 60s) but no global IP-based rate limiting |
| **CSRF** | No CSRF tokens; relies on same-origin policy and custom headers |
| **Multi-instance** | Session store is not shared across multiple backend instances |

---

## Keyboard Shortcuts

### Global Shortcuts

| Shortcut | Action |
|----------|--------|
| **Up / Down Arrow** | Navigate through flight list |
| **Enter** | Select highlighted flight |
| **Ctrl + Click** | Jump to flight details (works in both Overview and Flights mode) |
| **Escape** | Close modals, cancel editing |

### Dropdown Navigation

When a dropdown is open:

| Shortcut | Action |
|----------|--------|
| **Up / Down Arrow** | Navigate options |
| **Enter** | Select highlighted option |
| **Type** | Filter the list |

---

## Tips and Tricks

### Performance with Large Datasets

- The app uses DuckDB for fast queries even with thousands of flights
- If charts feel slow, try zooming into a smaller time range

### Organizing Flights

- Rename flights with meaningful names for easy searching
- Use manual tags for custom categorization (e.g., "Client Work", "Practice", "Scenic")
- Filter by tags to quickly find related flights

### Understanding Telemetry

| Observation | Explanation |
|-------------|-------------|
| **VPS differs from GPS altitude** | VPS uses visual sensors and measures height above ground |
| **RC signal drops** | Often indicate obstacles or range limits |
| **Faster voltage drop** | Battery voltage drops faster in cold weather |

### Map Tips

- Use satellite view for better spatial context
- 3D terrain helps visualize elevation changes
- Color-by-height reveals altitude patterns at a glance

### Backup Strategy

- Export backups regularly, especially before updates
- Store backups in a separate location
- Backup files are compressed and portable

### Docker Users

- All server settings are listed under [Server settings](#server-settings)
- Data persists in the Docker volume and survives container updates

### Privacy

Flights, pilots and equipment are stored on your server only. The app has no tracking. It does contact these services:

| Service | When | What it receives |
|---------|------|------------------|
| **DJI** | An encrypted DJI log is imported for the first time | Data from the log that DJI needs to provide its key |
| **Weather services** | After an import, from the server | A rough area and the time, see [Weather Data](#weather-data) |
| **Open-Meteo, OpenStreetMap** | You open the weather window of a flight, from your browser | The takeoff position, to estimate the weather or name the place |
| **GitHub** | A few times a day while the app is in use, from the server | That a server asks for the newest version of this app. Neither its version nor any data |
| **Map providers** | You look at a map, from your browser | Which part of the map you look at |
| **Your AI provider** | You use [chat](#flight-chat) or an [external agent](#external-agents) | Your questions and the flight data needed for the answer |

Use **Hide serial numbers** for screenshots.

---

## Frequently Asked Questions

### Flights and imports

**Which logs can I import?**

DJI `.txt`, DroneDeploy `.log` and `.tsv`, and CSV files from Litchi, Airdata, ATAKPilot2 and this app. See [Supported Formats](#supported-formats).

**Why is my DJI log skipped?**

Usually because there is no [DJI API key](#dji-api-key), or DJI rejected it. The import message says so. The server also needs internet access.

**Can I import the same log twice?**

Yes. Flights that are already there are skipped.

**I deleted a flight by mistake. Can I get it back?**

Import its log again. Its name, notes, color, manual tags, crew, mission type, flight authority and FRAT score return with it. Without the log, import a backup that contains the flight.

**Why does folder sync not bring back a flight I deleted?**

Deleted flights are blacklisted for sync. Import the file by hand, or remove it from [the blacklist](#sync-blacklist-behavior).

**Our flights stopped arriving from the controller. What now?**

Look at the key under **Settings → Device uploads**. If it is missing, it was revoked and the device needs a new one. If it was last used long ago, check the device's internet connection, and the endpoint and key in the flight app. If it was used recently, the device reaches the server, so look in the flight app for logs that were not sent.

### The flight record

**What is the difference between "None" and "Not set" for the flight authority?**

**None** means that somebody recorded that there was no authority. **Not set** means that nobody has answered yet.

**Is the weather the weather of today or of the flight?**

Of the flight. The window shows the time of the report. If it says **Estimated**, no airport report was available.

**Why is the town in the title card not the one I expect?**

The app shows the town nearest to the takeoff point. Near a city's edge, that can be a neighboring one.

**Why is the height above ground different from the maximum height?**

The maximum height is measured from the takeoff point. The [height above ground](#height-above-ground) is measured from the ground below the aircraft and is an estimate.

**Why are there no nearby aircraft?**

The drone needs an ADS-B receiver, the log has to contain its reports, and [ADS-B collection](#collect-ads-b-data-from-logs) has to be on when the log is imported. To add them to an older flight, delete it and import its log again.

**Can I see who changed a flight?**

No. People who share a profile are not told apart.

### Pilots, equipment and maintenance

**Where do pilots and equipment come from?**

From the logs. Whatever a log names is added by itself. You can also add both by hand.

**Why can I not delete a pilot or an aircraft?**

Because it still has flights. Give the flights to another pilot first, or mark the equipment as retired.

**How do I get rid of an alert?**

Select it. A health alert can be [dismissed](#deal-with-a-health-alert) or [kept on the flight record](#keep-a-warning-on-the-flight-record), or turned off for that kind of message. For the others, take care of the cause: close the defect, record the maintenance or enter the new expiry date.

**Does the app stop me from flying with a defect or an expired license?**

No. It only shows warnings.

### Profiles, access and data

**What is the difference between a profile and a pilot?**

A profile is a separate database with its own flights, pilots, equipment and password. Pilots are people within a profile. A team that wants to see its flights together uses one profile.

**I forgot the profile password.**

It cannot be looked up or reset in the app. Contact the administrator of your server.

**Why do I have to log in again?**

A login lasts 24 hours unless the administrator changed that. It also ends when the server restarts, for example after an update.

**Does "Import Backup" delete my current flights?**

No. It adds the flights of the backup and replaces those that are in both.

**Why do I see other units or another language than my colleague?**

Units, language, theme and formats are kept in each browser.

**Can I use the app on a phone?**

Yes, in the browser. Most browsers can also add it to the home screen. Large charts and tables are easier to read on a computer.

**How do I get a new version?**

An administrator updates the server. The bottom of every page shows the installed version and, when there is a newer one, **Update available**. This manual is updated with it.

---

## Troubleshooting

### Flight Will Not Import

| Check | Solution |
|-------|----------|
| **File format** | Ensure the file is a supported DJI `.txt`, DroneDeploy `.log`/`.tsv`, or recognized `.csv` export |
| **DJI API key** | Encrypted DJI logs need [your own key](#dji-api-key) |
| **Internet connection** | The server needs it for DJI log decryption on first import |
| **Isolate the issue** | Try importing a single file |

### Map Not Loading

| Check | Solution |
|-------|----------|
| **Internet connection** | Map tiles load from online sources |
| **Toggle views** | Try switching between satellite and street view |
| **Restart** | Refresh the page or restart the app |

### Charts Look Empty

| Check | Solution |
|-------|----------|
| **Telemetry data** | Verify the flight has telemetry data |
| **Flight duration** | Very short flights may have limited data |
| **Zoom level** | Try resetting zoom level |

---

For installation, updates and technical details, see the [README](../README.md).
