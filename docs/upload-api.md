# Device Upload API

Lets a flight controller app send flight logs straight to a self-hosted Open DroneLog server. Available in web/Docker mode only.

## Create a key

1. Open **Settings** and find **Device uploads**.
2. Enter a name for the device and select **Create key**.
3. Copy the key. You can select **View** beside it later to see it again.
4. Enter the upload endpoint and the key in the flight app.

A key belongs to one profile. It can add flights to that profile, but cannot read, change or delete anything. It works until you revoke it. Changing the profile password does not revoke it; deleting the profile does. Anyone who can open the profile can view its keys. Use one key per device, so that losing a device means revoking one key.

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
| `429` | More than 30 requests a minute with this key | Wait for `Retry-After` seconds |
| `5xx`, timeout, no connection | Temporary problem | Keep the log and retry later, waiting longer each time |

Errors have the form `{"error":"code","message":"..."}`.

Resend the same file bytes when retrying. An import that has started finishes even if the connection drops, and the retry then returns `duplicate`.

## Test the connection

```http
GET /upload/v1/status
Authorization: Bearer odl_up_...
```

Returns `200` with `{"status":"ok","key_name":"...","profile":"...","max_file_bytes":104857600}`, or `401`. Call this before sending a large file: a server may close the connection on a rejected upload before the app has read the `401`.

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

Tags can go in the metadata too: `"tags":[{"tag":"Pilot 2","tag_type":"manual"}]`. Use `manual` for tags that must stay, because regenerating smart tags in Settings replaces all `auto` tags.

See [custom parsers](custom_parsers.md#3-the-target-csv-format) for all supported columns.

## Reverse proxies

If a login proxy such as Authentik protects the site, let `/upload/v1/*` through without that login, because a flight app cannot complete it. Open only that path. The server checks the upload key itself. Always serve it over HTTPS.

## Storage

Uploads are checked against SHA-256 hashes in `upload_keys.json` in the data directory. A copy of each key for viewing is encrypted with AES-256-GCM in the `chat` directory, using the same `chat/master.key` as [Flight Chat](chat.md#encrypted-storage-and-docker-operations). Someone who can read the whole data directory can decrypt them.

Back up `upload_keys.json` and the whole `chat` directory together; flight backups contain neither. Without `chat/master.key`, existing keys keep working but cannot be viewed.
