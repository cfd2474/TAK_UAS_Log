# Device Upload API

Lets a flight controller app send flight logs straight to a self-hosted TAK UAS Log server, and download the list of pilots. Available in web/Docker mode only.

## Create a key

1. Open **Settings** and find **Device uploads**.
2. Enter a name for the device and select **Create key**.
3. Copy the key. You can select **View** beside it later to see it again.
4. Enter the upload endpoint and the key in the flight app.

A key belongs to one profile. It can add flights to that profile and [download its pilot list](#download-the-pilot-list), but cannot read, change or delete anything else. It works until you revoke it. Changing the profile password does not revoke it; deleting the profile does. Anyone who can open the profile can view its keys. Use one key per device, so that losing a device means revoking one key.

Settings shows when each key was last used. Every accepted request counts: uploads, connection tests and downloads of the pilot list, including those answered with `304`.

## Upload a log

```http
POST /upload/v1/logs
Authorization: Bearer odl_up_...
Content-Type: multipart/form-data
```

Send the log in a form field named `file`, with a file name that includes its extension.

```bash
curl -H "Authorization: Bearer $ODL_UPLOAD_KEY" \
  -F "file=@flight.csv" \
  https://logs.example.com/upload/v1/logs
```

The response arrives after the import finishes, so allow a client timeout of about 5 minutes.

### Responses

Decide what to do from the status code. A reverse proxy can answer some errors with a non-JSON body.

| Status | Meaning | What the app should do |
|---|---|---|
| `201` | Imported. `{"status":"imported","flight_id":"...","point_count":1234}` | Mark as sent |
| `200` | Already stored. `{"status":"duplicate"}` | Mark as sent |
| `400` | Incomplete upload, or no usable file | Retry; if it repeats, the request is malformed |
| `401` | Key missing, wrong or revoked | Stop, keep the log and alert the user |
| `413` | Larger than 100 MB | Do not retry; keep the log and alert the user |
| `422` | File type or contents cannot be imported | Do not retry; keep the log and alert the user |
| `429` | More than 30 requests a minute with this key, or more than 10 wrong keys a minute from this address | Wait for `Retry-After` seconds |
| `5xx`, timeout, no connection | Temporary problem | Keep the log and retry later, waiting longer each time |

Errors have the form `{"error":"code","message":"..."}`.

Resend the same file bytes when retrying. An import that has started finishes even if the connection drops, and the retry then returns `duplicate`.

## Test the connection

```http
GET /upload/v1/status
Authorization: Bearer odl_up_...
```

Returns `200` with `{"status":"ok","key_name":"...","profile":"...","max_file_bytes":104857600}`, or `401`. Call this before sending a large file: a server may close the connection on a rejected upload before the app has read the `401`.

## Download the pilot list

Offer the pilots of the profile for choosing, so that names are spelled the same everywhere. Available from version 4.34.0.

```http
GET /upload/v1/pilots.csv
Authorization: Bearer odl_up_...
If-None-Match: "..."
```

Returns `200` with a CSV file in UTF-8. Lines end with CRLF. Values with a comma, quote or line break are quoted, and quotes inside them are doubled:

```csv
Name,Agency,Pilot ID
Jane Doe,County Sheriff,107-4421
Sam Lee,"Fire, North Division",
```

- The file has every pilot in the key's profile, sorted by agency and name. License details, dates and notes are never included. Without pilots, it has only the first row.
- Every pilot has a name or a pilot ID; the other one and the agency can be empty.
- Find columns by their name in the first row. More columns may follow in later versions.
- Send a chosen pilot in the [`pilot` object](#pilot) of the flight log with the values from the file.
- Keep the `ETag` header and send it as `If-None-Match` the next time. An unchanged list is answered with `304` and no content.

| Status | What the app should do |
|---|---|
| `200` | Replace the stored list |
| `304` | Keep the stored list |
| `3xx`, or `200` without the three columns | A login page is in the way, see [Reverse proxies](#reverse-proxies). Keep the stored list and go on uploading |
| `401` | Keep the stored list and alert the user to the key |
| `404` | The server is older than 4.34.0; go on without the list |
| `429` | Wait for `Retry-After` seconds. The 30 requests a minute include uploads |
| `5xx`, timeout, no connection | Keep the stored list and try again later |

## CSV format

Any log the app can import is accepted. For your own app, write the Open DroneLog CSV format. A file is recognized when it is named `*.csv` and its header has:

- `time_s`, `lat` and `lng`
- `altitude_m` or `altitude_ft`
- one of `distance_to_home_m`, `distance_to_home_ft`, `height_m` or `height_ft`
- one of `metadata`, `vps_height_m`, `vps_height_ft` or `rc_aileron`

Always include `metadata`. Put a JSON object in it on the first data row, and leave it empty after that:

```csv
time_s,lat,lng,altitude_m,distance_to_home_m,height_m,battery_percent,metadata
0.0,34.00000,-117.00000,400.0,0.0,0.0,98,"{""drone_model"":""My Drone"",""drone_serial"":""SN-1"",""battery_serial"":""BAT-1"",""start_time"":""2026-03-14T15:30:00Z""}"
0.1,34.00001,-117.00000,400.4,1.1,0.4,98,
```

`drone_serial` and `start_time` let the server recognize the same flight when the file is exported again with different bytes. Without them, only an identical file counts as a duplicate.

### Pilot

Say who flew by adding a `pilot` object to the metadata:

```json
"pilot": {"name": "Jane Doe", "pilot_id": "107-4421", "agency": "County Sheriff"}
```

All three are text. Leave out or send `null` for `pilot` when nobody is set. A flight has one pilot, so if the pilot changes during a recording, send the one at the start.

The server adds new pilots to the profile's pilot list. It treats two entries as the same person when the agency and `pilot_id` match, or, when neither has an ID, when the agency and name match. Case and extra spaces are ignored. If someone corrected the pilot's name on the server, the correction is kept.

A bad `pilot` value never blocks an upload: unusable fields are ignored, and each field is cut to 200 characters. A flight that is already stored is reported as a `duplicate` and does not get the pilot from the new file.

### Tags

Tags can go in the metadata too: `"tags":[{"tag":"Pilot 2","tag_type":"manual"}]`. Use `manual` for tags that must stay, because regenerating smart tags in Settings replaces all `auto` tags.

See [custom parsers](custom_parsers.md#3-the-target-csv-format) for all supported columns.

## Reverse proxies

If a login proxy such as Authentik protects the site, let `/upload/v1/*` through without that login, because a flight app cannot complete it. Open only that path. A proxy that opens single addresses needs `POST /upload/v1/logs`, `GET /upload/v1/status` and, for the pilot list, `GET /upload/v1/pilots.csv`. The server checks the upload key itself. Always serve it over HTTPS.

Pass the client's address on in `X-Forwarded-For`, as Caddy does by default. The server uses it to limit wrong keys: after 10 in a minute, an address gets `429` instead of `401`, and the server log names it. A working key is always accepted, even from that address, so nobody can stop your devices from uploading by sending wrong keys.

## Storage

Uploads are checked against SHA-256 hashes in `upload_keys.json` in the data directory. A copy of each key for viewing is encrypted with AES-256-GCM in the `chat` directory, using the same `chat/master.key` as [Flight Chat](chat.md#encrypted-storage-and-docker-operations). Someone who can read the whole data directory can decrypt them.

Back up `upload_keys.json` and the whole `chat` directory together; flight backups contain neither. Without `chat/master.key`, existing keys keep working but cannot be viewed.
