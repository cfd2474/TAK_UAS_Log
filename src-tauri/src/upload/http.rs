//! HTTP routes: device uploads (upload key) and key management (app session).

use std::{
    path::Path as FsPath,
    sync::Arc,
    time::{Duration, Instant},
};

use axum::{
    extract::{
        multipart::MultipartError, DefaultBodyLimit, FromRequestParts, Multipart, Path, State,
    },
    http::{header, request::Parts, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::{io::AsyncWriteExt, sync::Semaphore};

use super::{
    keys::{self, KeyError, KeyInfo},
    pilot_list,
    rate_limit::RateLimiter,
    wrong_keys::WrongKeys,
};
use crate::parser::ParserError;
use crate::server::{err_response, has_allowed_extension, ErrorResponse, ProfileDb, WebAppState};
use crate::web_import::{import_file, ImportOutcome, ImportSource};

pub const MAX_FILE_BYTES: usize = 100 * 1024 * 1024;
/// Room for the multipart boundaries and headers around the file.
const MAX_BODY_BYTES: usize = MAX_FILE_BYTES + 1024 * 1024;
const MAX_FILE_NAME_BYTES: usize = 200;
const UPLOADS_PER_MINUTE: u32 = 30;
/// Uploads being received or waiting to import, across all keys.
const MAX_PENDING_UPLOADS: usize = 8;

#[derive(Clone)]
struct UploadState {
    app: WebAppState,
    limiter: Arc<RateLimiter>,
    wrong_keys: Arc<WrongKeys>,
    pending: Arc<Semaphore>,
    /// One import at a time: a retry that overlaps the original upload must
    /// see its result, or both would pass the duplicate check.
    importing: Arc<Semaphore>,
}

pub fn router(app: WebAppState) -> Router {
    let state = UploadState {
        app,
        limiter: Arc::new(RateLimiter::new(
            UPLOADS_PER_MINUTE,
            Duration::from_secs(60),
        )),
        wrong_keys: Arc::new(WrongKeys::new()),
        pending: Arc::new(Semaphore::new(MAX_PENDING_UPLOADS)),
        importing: Arc::new(Semaphore::new(1)),
    };
    Router::new()
        .route("/upload/v1/status", get(status))
        .route("/upload/v1/logs", post(upload_log))
        .route("/upload/v1/pilots.csv", get(pilots_csv))
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
        .with_state(state)
}

// ----------------------------------------------------------------------------
// Device endpoints
// ----------------------------------------------------------------------------

struct UploadError {
    status: StatusCode,
    code: &'static str,
    message: String,
    retry_after: Option<u64>,
}

impl UploadError {
    fn new(status: StatusCode, code: &'static str, message: impl Into<String>) -> Self {
        Self {
            status,
            code,
            message: message.into(),
            retry_after: None,
        }
    }

    fn rate_limited(message: &str, seconds: u64) -> Self {
        Self::new(StatusCode::TOO_MANY_REQUESTS, "rate_limited", message).retry_after(seconds)
    }

    fn retry_after(mut self, seconds: u64) -> Self {
        self.retry_after = Some(seconds);
        self
    }

    /// Details go to the log only; devices get a generic message.
    fn internal(detail: impl std::fmt::Display) -> Self {
        log::error!("[UPLOAD] {}", detail);
        Self::new(
            StatusCode::INTERNAL_SERVER_ERROR,
            "server_error",
            "The server could not complete this request. Try again later.",
        )
    }

    fn too_large() -> Self {
        Self::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "too_large",
            format!("Logs can be at most {} MB", MAX_FILE_BYTES / 1024 / 1024),
        )
    }

    fn bad_request(message: impl Into<String>) -> Self {
        Self::new(StatusCode::BAD_REQUEST, "bad_request", message)
    }
}

impl From<MultipartError> for UploadError {
    fn from(error: MultipartError) -> Self {
        if error.status() == StatusCode::PAYLOAD_TOO_LARGE {
            Self::too_large()
        } else {
            Self::bad_request(format!("Upload was incomplete or malformed: {}", error))
        }
    }
}

impl From<ParserError> for UploadError {
    fn from(error: ParserError) -> Self {
        match error {
            // Decrypting a DJI log depends on DJI's service and the server's key.
            ParserError::Api(_) | ParserError::EncryptionKeyRequired => Self::new(
                StatusCode::SERVICE_UNAVAILABLE,
                "decryption_unavailable",
                error.to_string(),
            )
            .retry_after(300),
            ParserError::Io(ref e) if e.kind() != std::io::ErrorKind::InvalidData => {
                Self::internal(error)
            }
            _ => Self::new(
                StatusCode::UNPROCESSABLE_ENTITY,
                "unreadable_log",
                error.to_string(),
            ),
        }
    }
}

impl IntoResponse for UploadError {
    fn into_response(self) -> Response {
        let body = Json(json!({ "error": self.code, "message": self.message }));
        let mut response = (self.status, body).into_response();
        if let Some(seconds) = self.retry_after {
            response
                .headers_mut()
                .insert(header::RETRY_AFTER, seconds.into());
        }
        if self.status == StatusCode::UNAUTHORIZED {
            response.headers_mut().insert(
                header::WWW_AUTHENTICATE,
                header::HeaderValue::from_static("Bearer"),
            );
        }
        response
    }
}

/// A request with a valid upload key. As an extractor it runs before the body
/// is read, so unauthenticated uploads are refused without receiving the file.
struct Device(KeyInfo);

#[axum::async_trait]
impl FromRequestParts<UploadState> for Device {
    type Rejection = UploadError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &UploadState,
    ) -> Result<Self, Self::Rejection> {
        let key = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.split_once(' '))
            .filter(|(scheme, _)| scheme.eq_ignore_ascii_case("bearer"))
            .map(|(_, key)| key.trim())
            .unwrap_or_default();
        let info = keys::validate(&state.app.data_dir, key).map_err(|error| match error {
            KeyError::Invalid => match state.wrong_keys.record(&parts.headers, Instant::now()) {
                Ok(()) => UploadError::new(
                    StatusCode::UNAUTHORIZED,
                    "invalid_key",
                    "The upload key is missing, wrong or revoked",
                ),
                Err(seconds) => UploadError::rate_limited("Too many wrong upload keys", seconds),
            },
            KeyError::Unavailable(detail) => UploadError::internal(detail),
        })?;
        state
            .limiter
            .admit(&info.id, Instant::now())
            .map_err(|seconds| {
                UploadError::rate_limited("Too many requests with this key", seconds)
            })?;
        // Every accepted request counts, so that reading data is visible too.
        if let Err(e) = keys::record_use(&state.app.data_dir, &info.id) {
            log::warn!("[UPLOAD] Could not record key use: {}", e);
        }
        Ok(Self(info))
    }
}

/// GET /upload/v1/pilots.csv — The pilots of the key's profile.
async fn pilots_csv(
    State(state): State<UploadState>,
    Device(key): Device,
    headers: HeaderMap,
) -> Result<Response, UploadError> {
    let db = state
        .app
        .db_for_profile(&key.profile)
        .map_err(UploadError::internal)?;
    let pilots = db
        .run_blocking(|db| db.pilot_details())
        .await
        .map_err(UploadError::internal)?;
    Ok(pilot_list::response(pilots, &headers))
}

async fn status(Device(key): Device) -> Json<Value> {
    Json(json!({
        "status": "ok",
        "key_name": key.name,
        "profile": key.profile,
        "max_file_bytes": MAX_FILE_BYTES,
    }))
}

/// Reduce a client-supplied name to a plain file name with an importable type.
fn safe_file_name(name: &str, data_dir: &FsPath) -> Result<String, UploadError> {
    let name = name.rsplit(['/', '\\']).next().unwrap_or_default().trim();
    if name.is_empty() || name.len() > MAX_FILE_NAME_BYTES || name.chars().any(char::is_control) {
        return Err(UploadError::bad_request(
            "The file needs a name of 1 to 200 bytes, including its extension",
        ));
    }
    let allowed = crate::plugins::get_allowed_extensions(data_dir)
        .into_iter()
        .collect();
    if !has_allowed_extension(name, &allowed) {
        return Err(UploadError::new(
            StatusCode::UNPROCESSABLE_ENTITY,
            "unsupported_type",
            "This file type cannot be imported",
        ));
    }
    Ok(name.to_owned())
}

async fn upload_log(
    State(state): State<UploadState>,
    Device(key): Device,
    mut multipart: Multipart,
) -> Result<Response, UploadError> {
    let pending = state.pending.clone().try_acquire_owned().map_err(|_| {
        UploadError::new(
            StatusCode::SERVICE_UNAVAILABLE,
            "busy",
            "The server is busy with other uploads",
        )
        .retry_after(30)
    })?;

    let mut field = loop {
        match multipart.next_field().await? {
            Some(field) if field.name() == Some("file") => break field,
            Some(_) => continue,
            None => {
                return Err(UploadError::bad_request(
                    "Send the log in a field named 'file'",
                ))
            }
        }
    };
    let file_name = safe_file_name(field.file_name().unwrap_or_default(), &state.app.data_dir)?;

    // Stream to disk so large logs are not held in memory.
    let temp_dir = tempfile::Builder::new()
        .prefix("drone-logbook-device-")
        .tempdir()
        .map_err(UploadError::internal)?;
    let path = temp_dir.path().join(&file_name);
    let mut file = tokio::fs::File::create(&path)
        .await
        .map_err(UploadError::internal)?;
    let mut size = 0;
    while let Some(chunk) = field.chunk().await? {
        size += chunk.len();
        if size > MAX_FILE_BYTES {
            return Err(UploadError::too_large());
        }
        file.write_all(&chunk)
            .await
            .map_err(UploadError::internal)?;
    }
    file.flush().await.map_err(UploadError::internal)?;
    drop(file);
    // The closing boundary only arrives with a complete upload.
    drop(field);
    while multipart.next_field().await?.is_some() {}
    if size == 0 {
        return Err(UploadError::bad_request("The file is empty"));
    }

    let db = state
        .app
        .db_for_profile(&key.profile)
        .map_err(UploadError::internal)?;
    let target = ProfileDb {
        db,
        profile: key.profile.clone(),
        data_dir: state.app.data_dir.clone(),
    };

    // Run detached: if the device loses its connection now, dropping a
    // half-finished import would leave a flight without telemetry, and the
    // retry would then be refused as a duplicate.
    let importing = state.importing.clone();
    let outcome = tokio::spawn(async move {
        let _pending = pending;
        let _turn = importing.acquire_owned().await;
        let outcome = import_file(&target, &path, &file_name, ImportSource::Device).await;
        drop(temp_dir);
        outcome
    })
    .await
    .map_err(UploadError::internal)?;

    match outcome {
        ImportOutcome::Imported {
            flight_id,
            point_count,
            ..
        } => {
            log::info!(
                "[UPLOAD] '{}' uploaded flight {} to profile '{}'",
                key.name,
                flight_id,
                key.profile
            );
            Ok((
                StatusCode::CREATED,
                Json(json!({
                    "status": "imported",
                    // A string, because ids can exceed what JavaScript numbers hold.
                    "flight_id": flight_id.to_string(),
                    "point_count": point_count,
                })),
            )
                .into_response())
        }
        ImportOutcome::Duplicate { .. } => {
            Ok(Json(json!({ "status": "duplicate" })).into_response())
        }
        ImportOutcome::ParseFailed(error) => Err(error.into()),
        ImportOutcome::FlightNotSaved(message)
        | ImportOutcome::TelemetryNotSaved { message, .. } => Err(UploadError::internal(message)),
    }
}

// ----------------------------------------------------------------------------
// Key management, authorized like the rest of the app's /api routes
// ----------------------------------------------------------------------------

type ApiError = (StatusCode, Json<ErrorResponse>);

fn key_list(pdb: &ProfileDb) -> Result<Json<Value>, ApiError> {
    keys::list(&pdb.data_dir, &pdb.profile)
        .map(|keys| {
            let viewable = keys::viewable(&pdb.data_dir, &pdb.profile);
            let keys: Vec<Value> = keys
                .into_iter()
                .map(|key| {
                    let viewable = viewable.contains(&key.id);
                    let mut value = json!(key);
                    value["viewable"] = viewable.into();
                    value
                })
                .collect();
            Json(json!({
                "profile": pdb.profile,
                "keys": keys,
                "max_keys": keys::MAX_KEYS_PER_PROFILE,
            }))
        })
        .map_err(|e| err_response(StatusCode::INTERNAL_SERVER_ERROR, e))
}

/// GET /api/upload-keys — List this profile's upload keys, without the secrets.
pub async fn list_upload_keys(pdb: ProfileDb) -> Result<Json<Value>, ApiError> {
    key_list(&pdb)
}

#[derive(Deserialize)]
pub struct CreateKey {
    profile: String,
    name: String,
}

/// POST /api/upload-keys — Create a key.
pub async fn create_upload_key(
    pdb: ProfileDb,
    Json(payload): Json<CreateKey>,
) -> Result<Json<Value>, ApiError> {
    // The caller may have switched profile in another tab.
    if payload.profile != pdb.profile {
        return Err(err_response(
            StatusCode::CONFLICT,
            "Profile changed; reopen Settings",
        ));
    }
    let (key, info) = keys::create(&pdb.data_dir, &pdb.profile, &payload.name)
        .map_err(|e| err_response(StatusCode::BAD_REQUEST, e))?;
    Ok(Json(json!({ "key": key, "info": info })))
}

/// GET /api/upload-keys/:id/key — Show a key again.
pub async fn reveal_upload_key(
    pdb: ProfileDb,
    Path(id): Path<String>,
) -> Result<impl IntoResponse, ApiError> {
    match keys::reveal(&pdb.data_dir, &pdb.profile, &id) {
        Ok(Some(key)) => Ok((
            [(header::CACHE_CONTROL, "no-store")],
            Json(json!({ "key": key })),
        )),
        Ok(None) => Err(err_response(
            StatusCode::NOT_FOUND,
            "This upload key cannot be viewed",
        )),
        Err(e) => Err(err_response(StatusCode::INTERNAL_SERVER_ERROR, e)),
    }
}

/// DELETE /api/upload-keys/:id — Revoke a key immediately.
pub async fn revoke_upload_key(
    pdb: ProfileDb,
    Path(id): Path<String>,
) -> Result<Json<Value>, ApiError> {
    match keys::revoke(&pdb.data_dir, &pdb.profile, &id) {
        Ok(true) => key_list(&pdb),
        Ok(false) => Err(err_response(StatusCode::NOT_FOUND, "Upload key not found")),
        Err(e) => Err(err_response(StatusCode::INTERNAL_SERVER_ERROR, e)),
    }
}
