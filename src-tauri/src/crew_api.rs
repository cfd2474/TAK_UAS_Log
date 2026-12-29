//! REST handler for the crew of a flight in the open profile.

use axum::{http::StatusCode, Json};
use serde::Deserialize;

use crate::crew::{CrewEntry, CrewMember};
use crate::database::{Database, DatabaseError};
use crate::server::{err_response, ErrorResponse, ProfileDb};

#[derive(Deserialize)]
pub struct SetCrew {
    flight_id: i64,
    crew: Vec<CrewEntry>,
}

/// PUT /api/flights/crew
pub async fn set_crew(
    pdb: ProfileDb,
    Json(request): Json<SetCrew>,
) -> Result<Json<Vec<CrewMember>>, (StatusCode, Json<ErrorResponse>)> {
    let work = move |db: &Database| db.set_crew(request.flight_id, &request.crew);
    pdb.db.run_blocking(work).await.map(Json).map_err(|error| {
        let status = match error {
            DatabaseError::InvalidCrew(_) => StatusCode::BAD_REQUEST,
            DatabaseError::PilotNotFound | DatabaseError::FlightNotFound(_) => {
                StatusCode::NOT_FOUND
            }
            _ => StatusCode::INTERNAL_SERVER_ERROR,
        };
        err_response(status, error.to_string())
    })
}
