//! REST handler for the airport weather report of a flight.

use axum::{extract::Query, http::StatusCode, Json};
use serde::Deserialize;

use crate::database::{Database, DatabaseError, FlightWeather};
use crate::server::{err_response, ErrorResponse, ProfileDb};

#[derive(Deserialize)]
pub struct FlightQuery {
    flight_id: i64,
}

/// GET /api/flight_weather?flight_id=...
pub async fn flight_weather(
    pdb: ProfileDb,
    Query(query): Query<FlightQuery>,
) -> Result<Json<FlightWeather>, (StatusCode, Json<ErrorResponse>)> {
    let work = move |db: &Database| db.flight_weather(query.flight_id);
    pdb.db.run_blocking(work).await.map(Json).map_err(|error| {
        let status = match error {
            DatabaseError::FlightNotFound(_) => StatusCode::NOT_FOUND,
            _ => StatusCode::INTERNAL_SERVER_ERROR,
        };
        err_response(status, error.to_string())
    })
}
