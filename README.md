<p align="center">
    <img src="src/assets/icon.png" alt="TAK UAS Log" width="160" />
</p>

<H1 align="center"> TAK UAS Log </H1>

> [!NOTE]
> **TAK UAS Log is a modified version of [Open DroneLog](https://github.com/arpanghosh8453/open-dronelog) by Arpan Ghosh**, changed since December 2026 and under the same [AGPL-3.0 license](LICENSE). It adds pilots and agencies, an equipment and maintenance page, reports, and automatic log uploads from a flight controller app. The source of this version is at [cfd2474/open-dronelog](https://github.com/cfd2474/TAK_UAS_Log).
>
> [Install the server](#docker-deployment-self-hosted-web) with Docker. The desktop and mobile apps of the original project are not part of this version.

<p align="center">A high-performance application for analyzing drone flight logs (DJI and Litchi CSV formats). A web app you host yourself with Docker. Built with DuckDB and React.</p>

<video src="https://github.com/user-attachments/assets/50e9f58b-5e91-44c3-a053-2224a52dab76" width="100%" autoplay loop muted playsinline controls></video>

> [!IMPORTANT]
> *DJI is a registered trademark of SZ DJI Technology Co., Ltd. DroneLogbook® is a registered trademark of DroneAnalytics Inc. Litchi is a trademark of VC Technology Ltd. Airdata or Airdata UAV is a trademark of Airdata UAV, Inc. This project is independent and is not affiliated with, sponsored by, authorized by, or endorsed by SZ DJI Technology Co., Ltd., DroneAnalytics Inc., VC Technology Ltd., Airdata UAV, Inc., or their affiliates.*

## Contents

- [Features](#features)
- [Accessing flight log files](#accessing-flight-log-files)
  - [Automated Sync Bridge](#automated-sync-windowsmac)
  - [DJI Cloud Sync](#dji-cloud-logs-sync)
  - [Manual Log Collection](#manual-log-collection)
  - [DroneDeploy Flight Recorder Logs](#dronedeploy-flight-recorder-logs)
  - [Airdata Exports](#airdata-exports)
- [Setup and installation](#setup-and-installation)
- [Usage](#usage)
- [Docker deployment (Self-hosted Web)](#docker-deployment-self-hosted-web)
- [Profiles and Password Protection](#profiles-and-password-protection)
- [Security Warning (Web/Docker)](#security-warning-webdocker)
- [Configuration](#configuration)
- [Flight Chat](#flight-chat)
- [External agents with MCP](#external-agents-with-mcp)
- [Context Management](#context-management)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [How to obtain your own DJI Developer API key](#how-to-obtain-your-own-dji-developer-api-key)
- [Contribution Guidelines](#contribution-guidelines)
- [License](#license)
- [Acknowledgments](#acknowledgments)

<p align="center">
    <img src="screenshots/Comparison.png" alt="Comparison chart" width="900" />
</p>
<p align="center">
    <img src="screenshots/interface_dark.png" alt="Interface (dark)" width="900" />
</p>
<p align="center">
    <img src="screenshots/individual_stats.png" alt="Individual stats" width="900" />
</p>
<p align="center">
    <img src="screenshots/weather_preview.png" alt="Weather preview" width="900" />
</p>
<p align="center">
    <img src="screenshots/map_dark.png" alt="Flight map replay (dark)" width="900" />
</p>
<p align="center">
    <img src="screenshots/mobile-interface.png" alt="Mobile app interface" width="900" />
</p>
<p align="center">
    <img src="screenshots/flight_report.png" alt="Flight report" width="900" />
</p>

## Features

- **High-Performance Analytics**: DuckDB-powered queries with automatic downsampling for large datasets. Free, open source, no subscription required.
- **AI-Assisted Flight Log Analysis**: Ask questions about your profile's logs in the [Chat tab](#flight-chat) using your own OpenAI-compatible API key. Find warning messages, compare flights and batteries, investigate anomalies, and explore summaries with tables and charts through read-only analysis tools.
- **External AI Agents via MCP**: Connect Codex, Claude Code, or another MCP client to the same analysis tools using [profile-specific, revocable tokens](#external-agents-with-mcp).
- **Multi-Format Support**: Import DJI logs (`.txt`), DroneDeploy Flight Recorder logs (`.log`/`.tsv`), Litchi CSV, Airdata CSV, and Open DroneLog CSV exports. Units are normalized automatically, and optional external parser plugins can be configured via `parsers.json`.
- **Smart Deduplication**: Prevents duplicate imports based on drone serial, battery serial, and start time.
- **Interactive Flight Maps**: 3D terrain, map-type selection (Satellite, Topographic, OpenStreetMap), flight replay with speed control (0.5x-16x), live telemetry overlay, and RC joystick visualization.
- **Telemetry Charts**: Height, speed, battery, cell voltages, attitude, RC signal, GPS, distance-to-home, velocity, battery full capacity, and battery remaining capacity with synchronized drag-to-zoom, per-profile telemetry color customization, and collapsible panel controls.
- **All Flight Data** groups full-duration charts, equipment history, and recorded RTK, wind, and obstacle data. Nearby aircraft are included on new imports unless **Collect ADS-B data from logs** is turned off in Settings.
- **Local-First Storage**: All data in a local DuckDB database. No cloud upload required (except DJI key fetch during first import).
- **Smart Tags**: Auto-tagging (Night Flight, High Speed, Low Battery, etc.) and offline reverse geocoding for location tags. Manual tags and bulk operations supported.on.
- **Filters & Search**: Date range (calendar + typed `YYYY-MM-DD` start/end quick entry), drone/battery/controller/color filters, duration/altitude/distance sliders, tag filter, map area filter, and filter inversion.
- **Overview Dashboard**: Aggregate stats, activity heatmap, pie charts by drone/battery/duration, time-of-day radial chart, cluster map with optional heatmap layer, and top-flight highlights.
- **Battery Health**: Per-battery health bars with cycle count tracking, serial renaming, per-minute usage history with zoom, and battery capacity history chart with multi-select battery dropdown showing full-charge capacity trends over time.
- **Equipment**: One page with all aircraft, batteries and payloads, their agency and use, and whether maintenance is due.
- **Defects**: Report problems with equipment, link them to a flight and follow the repair with a full history. Equipment that must not fly is marked.
- **Flight weather**: Each flight keeps the airport weather report (METAR) of the nearest station around takeoff, added by the server after import.
- **Alerts**: One page, with a count on its button, for open defects, maintenance that is due, battery and aircraft health warnings, and pilot licenses about to expire.
- **Height Above Ground**: Height over the ground directly below the aircraft, not just over the takeoff point, from the terrain data of the 3D map.
- **Reports**: Monthly and annual stats, use by aircraft, pilot, crew member, agency, battery, payload, mission type, flight authority and risk level, a flight log, maintenance and defect reports, for any period. Create your own or modify a ready-made one. Export as CSV, print or save as PDF.
- **Maintenance Tracking**: Separate intervals for each kind of service, such as propellers, motors or firmware checks, by flights, hours or days, with color-coded progress bars and date-based maintenance recording.
- **Exports**: CSV, JSON, GPX, KML, and Summary CSV export. FlyCard generator for shareable 1080x1080 social media images.
- **HTML Report**: Generate a configurable, print-ready flight regulation report (A4 layout) with selectable field groups, weather data, and day-by-day grouping. Can be printed as PDF via Ctrl+P. Pilot name and field preferences can be customized and will persist across sessions.
- **Manual Flight Entry**: Record flights without log files with optional coordinates and metadata.
- **Multi-Language Support**: Full internationalization with 11 language locales (English, German, Spanish, French, Italian, Japanese, Korean, Dutch, Polish, Portuguese, Chinese) and locale-aware number and date formatting.
- **Progressive Web App (PWA)**: Optionally install the application directly from the browser for a native-like experience on desktop and mobile.
- **Backup & Restore**: Export/import the full database across instances.
- **Pilots and Agencies**: Give each flight a pilot (name, pilot ID, agency), filter by pilot or agency, and see flights, hours and distance for each in the Overview. The summary follows the active filters and downloads as CSV. Pilots found in logs are saved and stay listed after their flights are deleted, until you delete them on the **Pilots** page. That page also keeps each pilot's type (Part 107, COA/COW or Other), license number with issue and expiry date, and notes, warns before a license expires, shows recent and night flights, and imports pilots from a CSV file.
- **Mission Type**: Mark each flight as an incident, training or anything else you type, and filter flights by it.
- **Flight Authority**: Record whether each flight was flown under 107, 91, a COA, a COW, an SGI, none or something else you type, and filter and report by it.
- **FRAT Score**: Record the total of your own flight risk assessment with each flight, who approved it and how the risk was lowered. Risk levels follow limits you set.
- **Flight Crew**: Record who helped with a flight besides the pilot, such as visual observers and payload operators, from the pilot list or by name. Filter flights by crew member; crew time is counted separately from pilot time.
- **Profile System**: Create multiple profiles to separate flight data by pilot, drone fleet, or purpose. Each profile has its own database, config, uploads, and sync folder.Optionally lock any profile (including the default) with a password.

## Accessing flight log files

You first need to collect the supported flight log files that you can import to this application.

### Automated Sync (Windows/Mac)

You can sync your DJI flight logs directly from the mobile (Android/iPhone) or RC/RC-2/RC-Pro directly and seamlessly using the `Litchi Hub Bridge` companion app on your Windows/Mac desktop or laptop. This is a free application that lets you sync your flight logs from the phone's DJI Fly app or the RC devices directly to a local folder. 

<a href="https://flylitchi.com/hub-bridge" target="_blank" rel="noopener noreferrer">
    <img width="200" height="68" alt="image" src="https://github.com/user-attachments/assets/1e1d9235-881a-434a-86b1-03a437c7d8ed" />
</a>

#### Download Here - [Windows](https://apps.microsoft.com/detail/9mz7gp4zqlhj) | [MacOS](https://dl.litchiapi.com/Litchi-Hub-Bridge-mac.dmg)

After installation, run it and check the tray menu (it usually gets minimizedto tray after start) - Right click on tray icon and pick settings - Check the `Start with Windows` in `General` tab and go to `Flight Logs Sync` tab to pick a local folder where the logs will be synced. Select the `Auto-sync when a device connects` for a seamless experience. After this setup, as soon as you plug in your RC or Android/iPhone (should be unlocked and mounted to your desktop/laptop) which you use to fly your drones, it will automatically search for the relevant folders and copy the .txt logs from there to your selected local folder. 

<img width="915" height="396" alt="image" src="https://github.com/user-attachments/assets/3d080d15-8a87-4126-b85e-a4de09ff688f" />

> [!TIP]
> After you set up TAK UAS Log, you will have an option to pick a Sync folder from where the application (TAK UAS Log) syncs files on startup for new log files. If you select the same log folder for both application, you will not have to find or copy new logs manually anymore - it syncs automatically with your TAK UAS Log application!

### DJI Cloud logs sync

<p align="center">
    <img src="screenshots/Syncing.png" alt="DJI Logs Sync application" width="900" />
</p>

[Drone Cloud Sync](https://github.com/arpanghosh8453/Drone-Cloud-Sync) is an add-on application that fetches flight logs backed up in DJI Cloud directly to a local folder on your device. Set that folder as TAK UAS Log's sync folder for seamless, wireless syncing. To avoid legal issues, the add-on is maintained separately and is not integrated into this application.

### Manual Log collection

This project supports modern DJI log files in the `.txt` format. For DJI fly apps on Android or RC remotes, they are usually in `Internal Storage > Android > data > dji.go.v5 > files > FlightRecord`. For iOS, Connect your iPhone/iPad to a computer, open iTunes/Finder, select the device, go to the "File Sharing" tab, select the DJI app, and copy the "Logs" folder. If you are already using other online sync applications, you can download the original logs files directly from there too. 

You can find more details resources from this simple [google search](https://www.google.com/search?q=where+can+i+find+the+DJI+log+files&oq=where+can+i+find+the+DJI+log+files)

Litchi flight logs can be exported as CSV files from the Litchi app.  Litchi-imported flights are automatically tagged with "Litchi" for easy filtering.

### DroneDeploy Flight Recorder Logs

DroneDeploy Flight Recorder exports can be imported directly in their native tab-separated `.log` or `.tsv` format. TAK UAS Log reads the metadata preamble and telemetry table, detects imperial or metric unit suffixes, normalizes values to metric storage units, and tags imported flights with "DroneDeploy". A `.log` or `.tsv` file whose contents do not match the DroneDeploy Flight Recorder format is skipped as incompatible.

### Airdata Exports

If you use Airdata to sync your flight logs, you can export the original DJI log files directly from the Airdata website:

1. Go to your [Airdata flight logs](https://app.airdata.com/) and click on `my account`
2. In the left sidebar, under `My Data` secction, pick `Download my data`
3. Click **Request Export** and wait for their email with zip containing the `.txt` files

![Airdata Export Guide](screenshots/Airdata_Export_Guide.png)

These exported log files can then be imported directly into TAK UAS Log.
## Setup and installation

TAK UAS Log runs on a server, or on any computer with Docker, and is used from a web browser. See [Docker deployment](#docker-deployment-self-hosted-web).

> [!IMPORTANT]
> When you are copying from RC or mobile device, you can NOT directly drag and drop the files to the interface. This is because these external devices are mounted differently and only accessible to the file manager. Please copy the files to a local folder or the device sync folder before trying to upload or sync.

> [!TIP]
> Explore the [full manual](/docs/manual.md) if you want to have a comprehensive overview of all the available options and features inside the app.

## Usage

1. **Import a Flight Log**: Click "Browse Files" or drag-and-drop a drone log file
2. **Select a Flight**: Click on a flight in the sidebar
3. **Analyze Data**: View telemetry charts and the 3D flight path on the map
4. **Filter/Search/Sort**: Use date range (calendar or typed `YYYY-MM-DD` start/end + Go), drone/device, battery serial filters, search, and sorting
5. **Overview Analytics**: Sidebar filters (date, drone, battery, duration) automatically apply to overview statistics
5. **Export**: Use the Export dropdown in the stats bar (CSV/JSON/GPX/KML)
6. **Backup & Restore**: Use Settings → Backup Database to export, or Import Backup to restore
7. **Configure Settings**: Set API key, theme, units, and view app data/log directories


## Docker deployment (Self-hosted Web)

The app is a self-hosted web application in one Docker container: an Axum REST backend, with Nginx serving the frontend and proxying API requests.

> [!TIP]
> For hosted/server deployments where you want a dedicated desktop/mobile uploader that watches a local folder and syncs logs to your hosted ODL server automatically, use the companion utility: [opendronelog-sync](https://github.com/arpanghosh8453/opendronelog-sync).

<p align="center">
    <img src="screenshots/ODL-sync-interface-dark.png" alt="ODL Sync utility" width="900" />
</p>

> [!IMPORTANT]
> This Web interface is primarily designed for Desktop or larger screen viewing. Basic mobile responsiveness is available but the full experience is best on larger screens.

### Quick start

You need [Docker](https://docs.docker.com/get-docker/) with Docker Compose, and Git.

```bash
git clone -c core.autocrlf=input https://github.com/cfd2474/TAK_UAS_Log
cd TAK_UAS_Log
docker compose up -d
```

Then open http://localhost:8080 in your browser. The `core.autocrlf` option is needed on Windows, where Git may otherwise change the line endings of the start script.

> **Note:** Docker downloads the finished image, for Intel/AMD and ARM computers. If you change the source code or `requirements.txt`, build your own with `docker compose up -d --build`. The first build takes 10–15 minutes.

### Updating

Run this in the folder of the project. On Windows, use Git Bash.

```bash
./update.sh
```

The script looks up the newest [released version](docs/release-notes.md), shows what is new and asks before it changes anything. It then:

1. Downloads the new version while the site keeps running.
2. Stops the site briefly and saves all data to the `backups` folder.
3. Starts the new version and checks that it answers. If it does not, the script puts the previous version back.

Your own changes to `docker-compose.yml` are kept. If they do not fit the new version, the script says so and changes nothing. Old backups are not deleted automatically.

GitHub builds each version, which takes about 15 minutes after its release. Until then the script does not offer it. If you have changed files that are part of the app, such as `requirements.txt`, the script builds the new version on your computer instead.

| Option | Meaning |
|---|---|
| `--check` | Only report whether there is an update. Prints `installed=`, `target=` and `update=yes` or `no`, and `pending=` for a newer version that cannot be downloaded yet. The exit code is 0 when up to date, 10 when there is an update and 1 after an error. |
| `--yes` | Do not ask, for automatic updates. |
| `--build` | Build the new version on this computer instead of downloading it. |
| `--version X.Y.Z` | Install this version instead of the newest. Going back to an older version is not possible. |

The installed version is shown at the bottom of every page. Programs can read it from `/api/version`.

If your copy is older than 4.11.0, it does not have the script yet. Get it with `git pull`, then run it.

**Restoring a backup.** This replaces all current data with the backup:

```bash
docker compose stop
docker compose run --rm --no-deps -T --entrypoint sh open-dronelog -c 'cd /data/drone-logbook && find . -mindepth 1 -delete && tar -xzf -' < backups/NAME.tgz
docker compose up -d
```

### Data persistence

All flight data (DuckDB database, cached decryption keys, and optionally uploaded log files) is stored in a Docker named volume (`drone-data`) mapped to `/data/drone-logbook` internally inside the container. Data persists across container restarts, image updates, and rebuilds. It is only removed if you explicitly delete the volume with `docker compose down -v`.

When `KEEP_UPLOADED_FILES=true` is set, original log files are preserved in an `uploaded` subfolder using their SHA256 hash as filename for deduplication.

### Environment variables

| Variable        | Default                | Description                                                                 |
|-----------------|------------------------|-----------------------------------------------------------------------------|
| `DATA_DIR`      | `/data/drone-logbook`  | Database and config storage                                                 |
| `RUST_LOG`      | `info`                 | Log level (debug, info, warn)                                               |
| `DJI_API_KEY`   | (none)                 | Your DJI API key, needed to import encrypted DJI logs. Can also be entered in Settings. See [How to obtain your own DJI Developer API key](#how-to-obtain-your-own-dji-developer-api-key). |
| `SYNC_LOGS_PATH`| (not set)              | Path to internal folder for automatic log import (e.g., `/sync-logs`)       |
| `SYNC_INTERVAL` | (not set)              | Cron expression for scheduled sync (e.g., `0 0 */8 * * *` for every 8 hours)|
| `KEEP_UPLOADED_FILES` | `true`      | When `true`, keeps copies of uploaded log files in the `uploaded` folder    |
| `COLLECT_ADB_B_DATA` | `true` | Collect ADS-B observations when importing or syncing logs. An explicit Docker value overrides the saved profile setting. |
| `PROFILE_CREATION_PASS` | (not set) | Master password required for creating or deleting profiles in web/Docker mode. When unset, anyone can create and delete profiles. |
| `MANAGER_OVERVIEW` | (not set) | Set to `true` to offer a read-only overview of every profile's flight totals, unlocked with the master password. Needs `PROFILE_CREATION_PASS`. |
| `DEFAULT_PROFILE_PASSWORD` | (not set) | Optional one-time initializer for the `default` profile password at startup. If a default password already exists, it is not overwritten and startup logs that initialization was skipped. If unset or empty (and no existing password), the default profile remains unprotected. |
| `CHAT_ALLOW_PRIVATE_PROVIDERS` | `false` | Allow trusted private/loopback model providers from Docker. Cloud metadata addresses remain blocked. |
| `ODL_MCP_ENABLED` | `false` | Starting value of **Allow external agents** for profiles that have not used the switch in Settings. |
| `ODL_MCP_PUBLIC_URL` | unset | Optional absolute external MCP URL, ending in `/mcp`, displayed in Settings. Set this when using a reverse proxy or URL prefix. |
| `SESSION_TTL_HOURS` | `24`           | Session token lifetime in hours. After expiry the user must re-authenticate. |

### Automatic log sync (Docker)

You can mount a folder containing your drone flight logs and have the app automatically import new files:

1. Uncomment the volume mount in `docker-compose.yml` and set the path to your logs folder:
   ```yaml
   - /path/to/your/drone/logs:/sync-logs:ro
   ```
2. Uncomment the `SYNC_LOGS_PATH` environment variable:
   ```yaml
   - SYNC_LOGS_PATH=/sync-logs
   ```
3. (Optional) Enable scheduled automatic sync by setting a cron expression:
   ```yaml
   - SYNC_INTERVAL=0 0 */8 * * *
   ```
4. Apply the change with `docker compose up -d`.

**Sync behavior:**
- Without `SYNC_INTERVAL`: Manual sync only - use the "Sync" button in the web interface to import new files
- With `SYNC_INTERVAL`: The server automatically syncs at the scheduled times, plus manual sync via the button

**Common cron expressions:**
| Expression | Schedule |
|------------|----------|
| `0 0 */8 * * *` | Every 8 hours |
| `0 0 0 * * *` | Daily at midnight |
| `0 0 */2 * * *` | Every 2 hours |
| `0 30 6 * * *` | Daily at 6:30 AM |
| `0 0 0 * * 0` | Weekly on Sunday at midnight |

The sync status and a manual "Sync" button will appear in the Import section when configured. During sync, the app shows file-by-file progress (current filename, X of Y counter).

### Keep uploaded files (Docker)

To retain copies of uploaded log files in Docker, enable the `KEEP_UPLOADED_FILES` environment variable (`true` by default):

Uploaded files are stored in `/data/drone-logbook/uploaded` inside the container (part of the `drone-data` volume). You can adjust the external mount volume to have direct access.

> [!TIP]
> You can set the external host path same for both `/sync-logs` and `/data/drone-logbook/uploaded` to unify the log file collection. Make sure to remove the `:ro` part from the `/sync-logs` mount. I do it myself for convinience, but we recommend our users to keep them separate to make sure you accidentally don't lose any log files from the sync folder due to overwrite or any issue with the application. 


## Profiles and Password Protection

TAK UAS Log supports multiple named profiles. Each profile is a fully isolated environment with its own database, config, uploads, and sync folder. Profiles are managed from the **profile selector** dropdown in the header.

### Creating and switching profiles

- Click the profile selector (top-left, next to the logo) and choose **New Profile**
- Enter a name and, optionally, a password to protect it
- Switch between profiles by selecting them from the dropdown
- Each browser tab can be on a different profile (uses `sessionStorage` for isolation)

### Password protection

- Set, change, or remove a profile password from **Settings → Profile Password**
- Protected profiles display a lock icon and prompt for a password when switching to them
- Passwords are hashed with **argon2id** and verified server-side
- In web/Docker mode, a session token is issued after successful authentication and sent via the `X-Session` header
- **Lockout policy**: 5 consecutive failed attempts lock the profile for 60 seconds

### Master password (web/Docker only)

Set the `PROFILE_CREATION_PASS` environment variable to require a master password for creating and deleting profiles. This is useful for shared or publicly exposed instances.

```yaml
environment:
  - PROFILE_CREATION_PASS=your-secret-master-password
```

When set, any create or delete operation must include the matching master password.

### All-profiles overview for managers (web/Docker only, opt-in)

For teams where one person looks after several pilots, set `MANAGER_OVERVIEW=true` together with `PROFILE_CREATION_PASS`. The profile menu then shows **All profiles overview**: combined flight totals on top and one row per profile underneath, which expands to show that profile's drones. The master password unlocks it, because the totals include password-protected profiles. It is read-only and stays off unless both variables are set.

```yaml
environment:
  - PROFILE_CREATION_PASS=your-secret-master-password
  - MANAGER_OVERVIEW=true
```

## Security Warning (Web/Docker)

> [!WARNING]
> **TAK UAS Log is designed as a local-first application and does NOT include TLS/HTTPS.** If you expose your instance to the internet, passwords and session tokens are transmitted in **plaintext** over HTTP.

**Strongly recommended for internet-facing deployments:**

1. **Use a reverse proxy** (e.g., Nginx, Caddy, Traefik) with TLS termination in front of the container
2. **Do not expose port 80 directly** to the public internet without encryption
3. Set `PROFILE_CREATION_PASS` to prevent unauthorized profile creation

### Security limitations

| Area | Limitation |
|------|------------|
| **Transport** | No built-in TLS - passwords and tokens sent in plaintext over HTTP |
| **Session storage** | Sessions are in-memory only; a server restart invalidates all sessions |
| **CSRF** | No CSRF token; relies on same-origin policy and the `X-Session` / `X-Profile` custom headers |
| **Brute force** | Argon2id provides strong hashing, but without TLS an attacker on the network can intercept tokens via MITM|

For production deployments, a reverse proxy with TLS is essential.

## Configuration

- **DJI API Key**: Stored locally in `config.json`. You can also provide it via `.env` or via the `settings` menu inside the application. No key is included; encrypted DJI logs need your own.
- **External Parsers**: Optional parser plugins can be configured in `parsers.json` (fixed path `/app/plugins/parsers.json` in the container).
- **Sync folder**: Set the `sync folder` with an environment variable for seamless log file import and re-import with de-duplication. The files uploaded through drag and drop or browse are also collected by default in the `Uploaded` folder of application storage (customizable with an environment variable). You can use a common folder (essentially unifying the raw log files storage location), but that is not generally recommended to prevent any mishaps or file overwrites.  
- **Database Location**: Stored in `/data/drone-logbook` in the container (persisted via a Docker volume).
- **API Guide**: Available API request paths and response structure is provided in the [API documentation](/docs/api-guide.md) page. 
- **Device uploads**: A flight controller app can push logs to a Docker server with an upload-only key. See the [Device Upload API](/docs/upload-api.md).
- **Log Files**: Logs are written to stdout (`docker logs`).

## Flight Chat

The **Chat** tab provides read-only analysis of the current profile using your own OpenAI or OpenAI-compatible API key. Discover models, use their default reasoning behavior, test tool calling, and ask for filtered flight searches, advanced grouped statistics, tables, or bar/line/donut charts. Chat can also explain how to use available features. Credentials and conversations use encrypted storage separate from flight backups in both desktop and Docker deployments.

![TAK UAS Log chat interface showing a low-battery warning search with flight results and export controls](screenshots/chat_interface.png)

Chat is off in new installs and new profiles. Turn on **Show chat** in Settings to show the Chat tab to everyone who uses the profile.

See the [flight chat guide](docs/chat.md) for setup, privacy, encryption-key persistence, local providers, query semantics and limits.

To test functionality, use an [OpenRouter API key](https://openrouter.ai/settings/keys) with the `openrouter/free` model. Free models have usage limits and variable availability. For regular use and complex analysis, we recommend a funded API key with a paid model for more reliable access and stronger reasoning. The [OpenRouter setup instructions](docs/chat.md#try-it-with-openrouter) show the required connection settings.

## External agents with MCP

Open **Settings → External agents** to connect Codex, Claude Code or another MCP client to the selected profile. First turn on **Allow external agents** there. The HTTP endpoint is `/mcp` on the same server.

Generate a named token in Settings and copy it when shown. Tokens expire after 90 days, apply to exactly one profile, and can be revoked individually. Password changes invalidate existing tokens. Only token hashes are stored, separately from flight backups and chat provider keys. The Settings panel includes the endpoint and Codex/Claude Code configuration. See [MCP access](docs/mcp.md) for deployment and client setup.

MCP exposes the same bounded, read-only analytics and feature-guidance tools as the built-in chat. It cannot change logs, accounts, passwords, settings or interface controls. External agents use their own model connection; the application’s saved model API key and chat history are never exposed. Chart specifications and tables are returned as structured data; rendering depends on the client.


## Context Management

This project uses a modular, machine-parsable context system under `context/` for agentic development.

- Setup and workflow guide: [`docs/context-management.md`](docs/context-management.md)
- Context root documentation: [`context/README.md`](context/README.md)

Core commands:

```bash
npm run context:build
npm run context:check
```

## Tech Stack

### Backend (Rust)
- **Axum 0.7**: Web REST API server
- **DuckDB**: Embedded analytical database (bundled, no installation required)
- **dji-log-parser**: DJI flight log parsing library
- **reverse_geocoder**: Offline city/country/continent geocoding (bundled GeoNames dataset)

### Frontend (React)
- **React 18 + TypeScript**: UI framework
- **Vite**: Build tool
- **Tailwind CSS**: Styling
- **Zustand**: State management
- **ECharts**: Telemetry charting
- **react-map-gl + MapLibre**: Map visualization
- **deck.gl**: 3D flight path overlay

## Project Structure

```
├── src-tauri/               # RUST BACKEND
│   ├── src/
│   │   ├── main.rs          # Entry point
│   │   ├── server.rs        # Axum REST API
│   │   ├── database.rs      # DuckDB connection & schema
│   │   ├── parser.rs        # Built-in parser dispatch and DJI log parser
│   │   ├── dronedeploy_parser.rs # DroneDeploy .log/.tsv parser
│   │   ├── models.rs        # Data structures
│   │   ├── api.rs           # DJI API key fetching (if present)
│   │   ├── profile_auth.rs  # Per-profile password hashing (argon2id)
│   │   └── session_store.rs # Session token management
│   └── Cargo.toml           # Rust dependencies
│
├── src/                     # REACT FRONTEND
│   ├── components/
│   │   ├── dashboard/       # Layout components
│   │   ├── charts/          # ECharts components
│   │   ├── map/             # MapLibre components
│   │   └── ui/              # Reusable UI components (Select)
│   ├── stores/              # Zustand state
│   ├── types/               # TypeScript interfaces
│   └── lib/
│       ├── utils.ts         # Utilities
│       └── api.ts           # Backend API client
│
├── docker/                  # DOCKER CONFIG
│   ├── nginx.conf           # Nginx reverse proxy config
│   └── entrypoint.sh        # Container startup script
│
├── Dockerfile               # Multi-stage build
├── docker-compose.yml       # Builds and runs this version
│
└── [App Data Directory]     # RUNTIME DATA
    ├── flights.db           # DuckDB database (flights, telemetry, flight_tags, keychains)
    ├── config.json          # API key and smart tags settings
    └── keychains/           # Cached decryption keys
```

## How to obtain your own DJI Developer API key

DJI encrypts the flight logs of its newer apps (log version 13 and later). To import such a log, TAK UAS Log asks DJI for the key to that log, and for this it needs a DJI API key of your own. No key is included. Everything else works without one, including CSV files and logs that arrive through device uploads as CSV.

To get a key:

1. Visit [DJI Developer Technologies](https://developer.dji.com/user) and log in. Create an account if you don't have one, this is different registration than your existing DJI account, but you can login with your existing account as well. 
2. Fill out personal info (for those who value privacy, I’m not sure if it needs to be real info)
3. Click `CREATE APP`, choose `Open API` as the App Type, and provide the necessary details like `App Name`, `Category`, and `Description`.
4. After creating the app, activate it through the link sent to your email.
6. On your developer user page, find your app's details to retrieve the 31 character long alphanumeric ApiKey (labeled as the SDK key or APP key). Do not use the APP ID number, that is not your API key. 


## Contribution Guidelines

We welcome meaningful contributions to TAK UAS Log! 

> [!IMPORTANT]
>
> Before implementing a new feature or fixing an existing bug, please **open an issue first** to discuss your idea with the maintainer to ensure it aligns with the project's scope and avoid any wasted effort on both ends.
>
> If you are using AI to help with your contribution, please disclose this in your PR and make sure you understand the code you are submitting. Please test the desired features throughly to ensure they work as expected and no existing features are broken.

For more details, see [CONTRIBUTING.md](CONTRIBUTING.md).

### Custom Parsers

TAK UAS Log supports optional external parser plugins for bringing in logs from additional formats beyond the built-in DJI, DroneDeploy, Litchi, Airdata, and Open DroneLog CSV support. You can configure parser definitions, map fields, and control how imported data is normalized.

See the guide: [custom parser documentation](/docs/custom_parsers.md).

### Telemetry video overlay

Check out the [Open Drone Log telemetry overlay poject](https://github.com/arpanghosh8453/opendronelog-overlay) for details on how to export overlay telemetry data on your videos.

## License

AGPL-3.0 - see [LICENSE](LICENSE) for details.

## Acknowledgments

- [dji-log-parser](https://github.com/lvauvillier/dji-log-parser) - DJI log parsing
- [DuckDB](https://duckdb.org/) - Analytical database
- [Esri World Imagery](https://www.esri.com/en-us/arcgis/products/arcgis-online/basemaps) - Satellite map tiles
- [OpenStreetMap](https://www.openstreetmap.org/copyright) - Base map data and contributors
- [OpenTopoMap](https://opentopomap.org/about) - Topographic map tiles and style (CC-BY-SA)
