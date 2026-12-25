//! REST handlers for equipment health.

use axum::{extract::Query, http::StatusCode, Json};
use serde::Deserialize;

use crate::database::{Database, DatabaseError};
use crate::health::FlightHealth;
use crate::server::{err_response, ErrorResponse, ProfileDb};

type ApiError = (StatusCode, Json<ErrorResponse>);

fn api_error(error: DatabaseError) -> ApiError {
    let status = match error {
        DatabaseError::FlightNotFound(_) => StatusCode::NOT_FOUND,
        _ => StatusCode::INTERNAL_SERVER_ERROR,
    };
    err_response(status, error.to_string())
}

#[derive(Deserialize)]
pub struct FlightQuery {
    flight_id: i64,
}

/// GET /api/flight_health?flight_id=...
pub async fn flight_health(
    pdb: ProfileDb,
    Query(query): Query<FlightQuery>,
) -> Result<Json<FlightHealth>, ApiError> {
    let work = move |db: &Database| db.flight_health(query.flight_id);
    pdb.db.run_blocking(work).await.map(Json).map_err(api_error)
}

/// GET /api/equipment_health
pub async fn fleet_health(pdb: ProfileDb) -> Result<Json<Vec<FlightHealth>>, ApiError> {
    let flights = pdb.db.run_blocking(Database::fleet_health).await;
    flights.map(Json).map_err(api_error)
}
