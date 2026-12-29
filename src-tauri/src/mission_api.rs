//! REST handler for the mission type of a flight in the open profile.

use axum::{http::StatusCode, Json};
use serde::Deserialize;

use crate::database::{Database, DatabaseError};
use crate::mission::Mission;
use crate::server::{err_response, ErrorResponse, ProfileDb};

#[derive(Deserialize)]
pub struct SetMission {
    flight_id: i64,
    /// Null for none. Required, so that leaving it out by mistake cannot clear it.
    #[serde(deserialize_with = "Option::deserialize")]
    mission: Option<Mission>,
}

/// PUT /api/flights/mission
pub async fn set_mission(
    pdb: ProfileDb,
    Json(request): Json<SetMission>,
) -> Result<Json<Option<Mission>>, (StatusCode, Json<ErrorResponse>)> {
    let work = move |db: &Database| db.set_mission(request.flight_id, request.mission);
    pdb.db.run_blocking(work).await.map(Json).map_err(|error| {
        let status = match error {
            DatabaseError::InvalidMission(_) => StatusCode::BAD_REQUEST,
            DatabaseError::FlightNotFound(_) => StatusCode::NOT_FOUND,
            _ => StatusCode::INTERNAL_SERVER_ERROR,
        };
        err_response(status, error.to_string())
    })
}
