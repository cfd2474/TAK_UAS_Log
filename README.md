<p align="center">
  <img src="src/assets/icon.png" alt="TAK UAS Log" width="140" />
</p>

<h1 align="center">TAK UAS Log</h1>

<p align="center">The flight log for drone teams: flights, pilots, equipment, maintenance and reports in one place, on your own server.</p>

<p align="center">
  <a href="#quick-start">Install</a> ·
  <a href="docs/manual.md">User manual</a> ·
  <a href="docs/release-notes.md">Release notes</a> ·
  <a href="https://github.com/cfd2474/TAK_UAS_Log/issues">Issues</a>
</p>

![Overview with totals, activity, pilots and charts](docs/images/overview.webp)

TAK UAS Log is made for public safety and other teams that share aircraft. Flight controllers can send their logs by themselves. Each flight becomes a complete record: who flew, with which crew, for what mission, under which authority and at what risk. From these records, the app keeps track of pilots, batteries, maintenance and defects, and makes the reports.

It runs in one Docker container and is used in the browser. All data stays in a database on your server, without a cloud service or subscription. The few things it looks up on the internet are listed under [Privacy](docs/manual.md#privacy).

*The people, aircraft and flights in the pictures are made up.*

## Contents

- [What it does](#what-it-does)
- [Quick start](#quick-start)
- [First steps](#first-steps)
- [Getting your logs in](#getting-your-logs-in)
- [Updating](#updating)
- [Configuration](#configuration)
- [Security](#security)
- [Documentation](#documentation)
- [Development](#development)
- [License and credits](#license-and-credits)

## What it does

### A complete record of every flight

![Flight record with title card, pilot and crew, mission type, authority, FRAT score and notes](docs/images/flight-record.webp)

- **[Title card](docs/manual.md#title-card):** name, nearest town, start time, and the aircraft, controller, batteries and payloads with serial numbers and firmware.
- **[Pilot and crew](docs/manual.md#flight-crew):** the pilot comes from the log. Add visual observers, payload operators and instructors.
- **[Mission type](docs/manual.md#mission-type):** incident, training or your own text.
- **[Flight authority](docs/manual.md#flight-authority):** 107, 91, COA, COW, SGI, none or your own text.
- **[FRAT score](docs/manual.md#frat-score):** the result of your risk assessment, with the risk level, what was done about it and who approved the flight.
- **[Weather](docs/manual.md#weather-data):** the airport report (METAR) from the time of the flight, saved with it.
- **[Notes](docs/manual.md#flight-notes)** and **[tags](docs/manual.md#tags-system)**, which you can filter by.

### Replay and analysis

![Replay with the aircraft, the camera cone and the values at that moment](docs/images/replay.webp)

- **[Replay](docs/manual.md#flight-replay)** on a 3D terrain map, with the direction of the camera, stick movements, live values and messages from the flight app.
- **[Path colors](docs/manual.md#color-by-options)** for height, speed, battery, signal strength and more.
- **[Height above ground](docs/manual.md#height-above-ground)** below the aircraft, not only above the takeoff point.
- **[Nearby aircraft](docs/manual.md#all-flight-data)** that the drone received over ADS-B, on the map and as a list.
- **[Charts](docs/manual.md#telemetry-charts)** of all recorded values, linked to each other and to the map.

### Equipment, maintenance and defects

![Equipment page with three aircraft, one marked Do not fly](docs/images/equipment.webp)

- **[Equipment](docs/manual.md#equipment-page):** aircraft, batteries, payloads and controllers appear by themselves from the logs, with their use, agency and firmware.
- **[Maintenance](docs/manual.md#maintenance-tracking):** an interval for each service, such as propellers every 200 flights or 365 days.
- **[Defects](docs/manual.md#defects):** report a problem, follow its repair, and mark equipment that must not fly.
- **[Battery health](docs/manual.md#equipment-page):** finds weak cells and shows whether they get worse.
- **[Alerts](docs/manual.md#alerts-page):** one page with everything that needs attention, including licenses that are about to expire.

![Alerts page with defects, health, licenses and maintenance](docs/images/alerts.webp)

### Pilots

![Pilots page with license dates and recent flying](docs/images/pilots.webp)

[Pilots](docs/manual.md#pilots-page) are found in the logs or imported from a CSV file. The page shows their agency, license with expiry date, flight time, and recent and night flights.

### Reports and exports

![Report by flight authority](docs/images/reports.webp)

- **[15 ready-made reports](docs/manual.md#reports-page)** for any period, such as monthly stats or flights by pilot, agency, mission type and flight authority. Change them or make your own, then print, save as PDF or download as CSV.
- **[HTML report](docs/manual.md#html-report):** a printable record of single flights with the fields you choose.
- **[Exports](docs/manual.md#exporting-data):** CSV, JSON, GPX and KML.

### For teams

- **[Profiles](docs/manual.md#profiles)** keep the data of separate teams apart, each with its own database and optional password.
- **14 languages**, metric or imperial units, light or dark, on a computer or a phone.
- **[Flight chat](docs/manual.md#flight-chat)** and **[external agents](docs/manual.md#external-agents):** let an AI model of your choice answer questions about the flights. Both only read, and both are off until you turn them on.

## Quick start

You need [Docker](https://docs.docker.com/get-docker/) with Docker Compose, and Git.

```bash
git clone -c core.autocrlf=input https://github.com/cfd2474/TAK_UAS_Log
cd TAK_UAS_Log
docker compose up -d
```

Then open http://localhost:8080 in your browser. Docker downloads the finished image, for Intel/AMD and ARM computers.

Before other people can reach the server, read [Security](#security).

<details>
<summary>Notes for Windows and for your own builds</summary>

- The `core.autocrlf` option is needed on Windows, where Git may otherwise change the line endings of the start script.
- If you change the source code or `requirements.txt`, build your own image with `docker compose up -d --build`. The first build takes 10–15 minutes.
- The image, container and data volume are named after `open-dronelog`, the project this one is based on.

</details>

## First steps

1. Open **Settings** with the gear icon and choose your units, language and time format.
2. Set a [profile password](docs/manual.md#profile-password).
3. [Bring in flights](#getting-your-logs-in).
4. Open a flight and [complete its record](docs/manual.md#3-complete-the-flight-record).
5. Enter the [licenses of your pilots](docs/manual.md#pilots-page) and the [maintenance intervals](docs/manual.md#maintenance-tracking).

The [walkthrough](docs/manual.md#walkthrough) explains each step, and the [worked examples](docs/manual.md#worked-examples) show complete tasks, such as a search and rescue flight from upload to finished record. In the app, the manual is under **Settings → Docs**.

## Getting your logs in

| Way | How |
|---|---|
| **From the flight controller** | Create a key under **Settings → Device uploads** and enter it in the flight app, such as ATAKPilot2. New flights then arrive by themselves. See [Device uploads](docs/manual.md#device-uploads) |
| **By hand** | Drag files onto the import area, or select **Browse** |
| **From a folder on the server** | Set up a [sync folder](#sync-folder) |
| **Without a log** | Select **Manual Entry** and type in the flight |

| Format | Files |
|---|---|
| ATAKPilot2 and exports of this app | `.csv` (Open DroneLog format) |
| DJI | `.txt`. Logs of version 13 and later need [your own DJI API key](#how-to-obtain-your-own-dji-developer-api-key) |
| DroneDeploy Flight Recorder | `.log`, `.tsv` |
| Litchi, Airdata | `.csv` |
| Others | With a [parser of your own](docs/custom_parsers.md) |

Importing a log twice does no harm: a flight that is already there is skipped.

<details>
<summary>Where to find DJI logs</summary>

- **Android and DJI remote controllers:** usually in `Internal Storage > Android > data > dji.go.v5 > files > FlightRecord`. Copy the files to a folder on your computer first. They cannot be dragged into the browser straight from the device.
- **iPhone and iPad:** connect the device to a computer, open it in Finder or iTunes, choose the DJI app under **File Sharing** and copy the **Logs** folder.
- **Airdata:** on [app.airdata.com](https://app.airdata.com/), open **My account → Download my data** and select **Request Export**. You get the original `.txt` files by e-mail.
- **DJI's cloud:** [Drone Cloud Sync](https://github.com/arpanghosh8453/Drone-Cloud-Sync), a separate program, downloads them into a folder.

</details>

### How to obtain your own DJI Developer API key

DJI encrypts the flight logs of its newer apps (log version 13 and later). To import such a log, TAK UAS Log asks DJI for the key to that log, and for this it needs a DJI API key of your own. No key is included. Everything else works without one, including CSV files and device uploads as CSV.

1. Log in at [DJI Developer Technologies](https://developer.dji.com/user). If you have no developer account yet, register first. You can use your existing DJI account to log in.
2. Select **Create App**, choose **Open API** as the App Type and fill in the name, category and description.
3. Activate the app with the link that DJI sends you by e-mail.
4. Open the app's details and copy its **ApiKey**, 31 letters and digits, also called SDK key or APP key. The APP ID is not the key.
5. Enter it in the app under **Settings → DJI API Key**, in the Default profile.

## Updating

When a newer version has been published, the bottom of every page shows **Update available**. If another tool installed the app for you, update it there. Otherwise, run this in the folder of the project. On Windows, use Git Bash.

```bash
./update.sh
```

The script looks up the newest [released version](docs/release-notes.md), shows what is new and asks before it changes anything. It then:

1. Downloads the new version while the site keeps running.
2. Stops the site briefly and saves all data to the `backups` folder.
3. Starts the new version and checks that it answers. If it does not, the script puts the previous version back.

Your own changes to `docker-compose.yml` are kept. If they do not fit the new version, the script says so and changes nothing. Old backups are not deleted automatically.

| Option | Meaning |
|---|---|
| `--check` | Only report whether there is an update. Prints `installed=`, `target=` and `update=yes` or `no`, and `pending=` for a newer version that cannot be downloaded yet. The exit code is 0 when up to date, 10 when there is an update and 1 after an error. |
| `--yes` | Do not ask, for automatic updates. |
| `--build` | Build the new version on this computer instead of downloading it. This happens by itself if you have changed files that are part of the app. |
| `--version X.Y.Z` | Install this version instead of the newest. Going back to an older version is not possible. |

Programs can read the installed version from `/api/version`. A copy older than 4.11.0 does not have the script yet: get it with `git pull`, then run it.

### Restoring a backup

This replaces **all** current data with a backup that the script made:

```bash
docker compose stop
docker compose run --rm --no-deps -T --entrypoint sh open-dronelog -c 'cd /data/drone-logbook && find . -mindepth 1 -delete && tar -xzf -' < backups/NAME.tgz
docker compose up -d
```

To save or move a single profile, use **Backup Database** and **Import Backup** in [Settings](docs/manual.md#data-management).

## Configuration

Most settings are in the app and described in the [manual](docs/manual.md#settings). The ones below belong to the server. Set them in `docker-compose.yml` and apply them with `docker compose up -d`.

### Environment variables

| Variable | Default | Description |
|---|---|---|
| `DJI_API_KEY` | (none) | Your [DJI API key](#how-to-obtain-your-own-dji-developer-api-key). Can also be entered in Settings |
| `SYNC_LOGS_PATH` | (not set) | Folder in the container from which logs are imported, such as `/sync-logs` |
| `SYNC_INTERVAL` | (not set) | When to import from it automatically, as a cron expression with seconds |
| `KEEP_UPLOADED_FILES` | `true` | Keep a copy of every uploaded log in the `uploaded` folder of the data |
| `COLLECT_ADB_B_DATA` | `true` | Record nearby aircraft from new logs. If you set it, it overrides the switch in Settings for every profile |
| `PROFILE_CREATION_PASS` | (not set) | Master password for creating and deleting profiles. Without it, anyone who can open the app can do both |
| `MANAGER_OVERVIEW` | (not set) | `true` offers a read-only [overview of all profiles](docs/manual.md#overview-of-all-profiles). Needs `PROFILE_CREATION_PASS` |
| `DEFAULT_PROFILE_PASSWORD` | (not set) | First password of the Default profile. Ignored if it already has one |
| `SESSION_TTL_HOURS` | `24` | How many hours a login lasts |
| `ODL_MCP_ENABLED` | `false` | `true` allows external agents in profiles where nobody has used the switch in Settings |
| `ODL_MCP_PUBLIC_URL` | (not set) | Address for external agents that Settings shows, ending in `/mcp`. Set it behind a reverse proxy |
| `CHAT_ALLOW_PRIVATE_PROVIDERS` | `false` | `true` allows the chat to use an AI model in your own network |
| `DATA_DIR` | `/data/drone-logbook` | Folder of the database and settings in the container |
| `RUST_LOG` | `info` | How much the server logs: `debug`, `info` or `warn`. Read it with `docker compose logs` |

### Sync folder

The app can import new logs from a folder on the server. In `docker-compose.yml`, remove the `#` before these lines and enter your folder:

```yaml
    volumes:
      - /path/to/your/drone/logs:/sync-logs:ro
    environment:
      - SYNC_LOGS_PATH=/sync-logs
      - SYNC_INTERVAL=0 0 */8 * * *
```

This example imports every 8 hours. `0 30 6 * * *` would be daily at 6:30. Without `SYNC_INTERVAL`, logs are only imported when someone selects **Sync**.

### Where the data is

Everything is in the Docker volume `drone-data` and survives restarts and updates. **`docker compose down -v` deletes it**, along with all flights. Without `-v`, it stays.

## Security

> [!WARNING]
> The app has no HTTPS of its own. Without a reverse proxy, passwords and logins cross the network unencrypted.

If the server can be reached from outside your own network:

1. Put a reverse proxy with HTTPS in front of it, such as Caddy, nginx or Traefik, and do not open the app's own port to the internet.
2. Set a password for every profile. Without one, anyone who reaches the app can see and change its data.
3. Set `PROFILE_CREATION_PASS`, so that strangers cannot create or delete profiles.

People who share a profile are not told apart: the app does not record who changed what. The manual lists the [other limits](docs/manual.md#current-security-limitations).

## Documentation

| Document | For |
|---|---|
| [User manual](docs/manual.md) | Everyone who uses the app, with a [walkthrough](docs/manual.md#walkthrough), [examples](docs/manual.md#worked-examples) and [FAQ](docs/manual.md#frequently-asked-questions) |
| [Release notes](docs/release-notes.md) | What changed in each version |
| [Device upload API](docs/upload-api.md) | Developers of flight apps that send logs |
| [API guide](docs/api-guide.md) | Developers of other programs that use the data |
| [External agents](docs/mcp.md) | Connecting Claude Code, Codex or another MCP client |
| [Flight chat](docs/chat.md) | Setting up the chat with an AI provider |
| [Custom parsers](docs/custom_parsers.md) | Importing other log formats |
| [Releasing](docs/releasing.md) | The maintainer |

## Development

The server is written in Rust (`src-tauri/`, with Axum and DuckDB), the web app in TypeScript (`src/`, with React, Tailwind CSS, ECharts, MapLibre and deck.gl). In the container (`docker/`), nginx serves the web app and passes requests on to the server.

Build and run your own version with `docker compose up -d --build`. [Context management](docs/context-management.md) describes the machine-readable overview of the code in `context/`.

Please open an [issue](https://github.com/cfd2474/TAK_UAS_Log/issues) before you work on a larger change, and see [CONTRIBUTING.md](CONTRIBUTING.md).

## License and credits

TAK UAS Log is a modified version of [Open DroneLog](https://github.com/arpanghosh8453/open-dronelog) by Arpan Ghosh, changed since December 2026. Like the original, it is licensed under the [AGPL-3.0](LICENSE). If you offer a changed version to others over a network, you have to offer them its source code too. The desktop and phone apps of the original are not part of this project.

It builds on [dji-log-parser](https://github.com/lvauvillier/dji-log-parser), [DuckDB](https://duckdb.org/), maps by [Esri](https://www.esri.com/en-us/arcgis/products/arcgis-online/basemaps), [OpenStreetMap](https://www.openstreetmap.org/copyright), [CARTO](https://carto.com/attributions) and [OpenTopoMap](https://opentopomap.org/about) (CC-BY-SA), place names by [GeoNames](https://www.geonames.org/), and weather reports from [aviationweather.gov](https://aviationweather.gov) and [Iowa State University](https://mesonet.agron.iastate.edu).

*DJI is a registered trademark of SZ DJI Technology Co., Ltd. DroneLogbook® is a registered trademark of DroneAnalytics Inc. Litchi is a trademark of VC Technology Ltd. Airdata is a trademark of Airdata UAV, Inc. This project is independent and is not affiliated with, sponsored by, authorized by or endorsed by any of these companies or their affiliates.*
