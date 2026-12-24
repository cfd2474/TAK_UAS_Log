//! REST handlers for the pilot list of the open profile.

use axum::{extract::Path, http::StatusCode, Json};
use serde::Deserialize;

use crate::database::DatabaseError;
use crate::pilots::{Pilot, PilotDetails, PilotListEntry};
use crate::server::{err_response, ErrorResponse, ProfileDb};

const MAX_FLIGHTS_PER_REQUEST: usize = 10_000;

type ApiError = (StatusCode, Json<ErrorResponse>);

fn api_error(error: DatabaseError) -> ApiError {
    let status = match error {
        DatabaseError::InvalidPilot(_) => StatusCode::BAD_REQUEST,
        DatabaseError::PilotNotFound | DatabaseError::FlightNotFound(_) => StatusCode::NOT_FOUND,
        DatabaseError::PilotExists | DatabaseError::PilotHasFlights(_) => StatusCode::CONFLICT,
        _ => StatusCode::INTERNAL_SERVER_ERROR,
    };
    err_response(status, error.to_string())
}

/// GET /api/pilots
pub async fn list_pilots(pdb: ProfileDb) -> Result<Json<Vec<PilotListEntry>>, ApiError> {
    let pilots = pdb.db.run_blocking(|db| db.list_pilots()).await;
    pilots.map(Json).map_err(api_error)
}

/// POST /api/pilots
pub async fn create_pilot(
    pdb: ProfileDb,
    Json(details): Json<PilotDetails>,
) -> Result<(StatusCode, Json<Pilot>), ApiError> {
    let created = pdb
        .db
        .run_blocking(move |db| db.create_pilot(&details))
        .await;
    created
        .map(|pilot| (StatusCode::CREATED, Json(pilot)))
        .map_err(api_error)
}

/// PUT /api/pilots/:id
pub async fn update_pilot(
    pdb: ProfileDb,
    Path(id): Path<String>,
    Json(details): Json<PilotDetails>,
) -> Result<Json<Pilot>, ApiError> {
    let work = move |db: &crate::database::Database| db.update_pilot(&id, &details);
    pdb.db.run_blocking(work).await.map(Json).map_err(api_error)
}

/// DELETE /api/pilots/:id
pub async fn delete_pilot(pdb: ProfileDb, Path(id): Path<String>) -> Result<StatusCode, ApiError> {
    let deleted = pdb.db.run_blocking(move |db| db.delete_pilot(&id)).await;
    deleted.map(|()| StatusCode::NO_CONTENT).map_err(api_error)
}

#[derive(Deserialize)]
pub struct AssignPilot {
    flight_ids: Vec<i64>,
    /// Record ID, or null for no pilot. Required, so that leaving it out by
    /// mistake cannot clear the pilot.
    #[serde(deserialize_with = "Option::deserialize")]
    pilot: Option<String>,
}

/// PUT /api/flights/pilot
pub async fn assign_pilot(
    pdb: ProfileDb,
    Json(request): Json<AssignPilot>,
) -> Result<StatusCode, ApiError> {
    if request.flight_ids.len() > MAX_FLIGHTS_PER_REQUEST {
        return Err(err_response(StatusCode::BAD_REQUEST, "Too many flights"));
    }
    let work = move |db: &crate::database::Database| {
        db.assign_pilot(&request.flight_ids, request.pilot.as_deref())
    };
    let assigned = pdb.db.run_blocking(work).await;
    assigned.map(|()| StatusCode::NO_CONTENT).map_err(api_error)
}
