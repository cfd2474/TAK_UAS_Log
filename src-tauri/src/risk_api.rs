//! REST handler for the risk assessment of a flight in the open profile.

use axum::{http::StatusCode, Json};
use serde::Deserialize;

use crate::database::{Database, DatabaseError};
use crate::risk::{Risk, RiskEntry};
use crate::server::{err_response, ErrorResponse, ProfileDb};

#[derive(Deserialize)]
pub struct SetRisk {
    flight_id: i64,
    /// Null for none. Required, so that leaving it out by mistake cannot clear it.
    #[serde(deserialize_with = "Option::deserialize")]
    risk: Option<RiskEntry>,
}

/// PUT /api/flights/risk
pub async fn set_risk(
    pdb: ProfileDb,
    Json(request): Json<SetRisk>,
) -> Result<Json<Option<Risk>>, (StatusCode, Json<ErrorResponse>)> {
    let work = move |db: &Database| db.set_risk(request.flight_id, request.risk.as_ref());
    pdb.db.run_blocking(work).await.map(Json).map_err(|error| {
        let status = match error {
            DatabaseError::InvalidRisk(_) => StatusCode::BAD_REQUEST,
            DatabaseError::FlightNotFound(_) => StatusCode::NOT_FOUND,
            _ => StatusCode::INTERNAL_SERVER_ERROR,
        };
        err_response(status, error.to_string())
    })
}
