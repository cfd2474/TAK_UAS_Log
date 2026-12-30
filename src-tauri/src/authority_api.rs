//! REST handler for the flight authority of a flight in the open profile.

use axum::{http::StatusCode, Json};
use serde::Deserialize;

use crate::authority::Authority;
use crate::database::{Database, DatabaseError};
use crate::server::{err_response, ErrorResponse, ProfileDb};

#[derive(Deserialize)]
pub struct SetAuthority {
    flight_id: i64,
    /// Null for not set. Required, so that leaving it out by mistake cannot clear it.
    #[serde(deserialize_with = "Option::deserialize")]
    authority: Option<Authority>,
}

/// PUT /api/flights/authority
pub async fn set_authority(
    pdb: ProfileDb,
    Json(request): Json<SetAuthority>,
) -> Result<Json<Option<Authority>>, (StatusCode, Json<ErrorResponse>)> {
    let work = move |db: &Database| db.set_authority(request.flight_id, request.authority);
    pdb.db.run_blocking(work).await.map(Json).map_err(|error| {
        let status = match error {
            DatabaseError::InvalidAuthority(_) => StatusCode::BAD_REQUEST,
            DatabaseError::FlightNotFound(_) => StatusCode::NOT_FOUND,
            _ => StatusCode::INTERNAL_SERVER_ERROR,
        };
        err_response(status, error.to_string())
    })
}
