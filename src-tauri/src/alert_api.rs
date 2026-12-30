//! REST handlers for dismissed alerts of the open profile.

use axum::{extract::Path, http::StatusCode, Json};

use crate::alerts::{Dismissal, NewDismissal};
use crate::database::{Database, DatabaseError};
use crate::server::{err_response, ErrorResponse, ProfileDb};

type ApiError = (StatusCode, Json<ErrorResponse>);

fn api_error(error: DatabaseError) -> ApiError {
    let status = match error {
        DatabaseError::InvalidDismissal(_) => StatusCode::BAD_REQUEST,
        DatabaseError::DismissalNotFound | DatabaseError::FlightNotFound(_) => {
            StatusCode::NOT_FOUND
        }
        _ => StatusCode::INTERNAL_SERVER_ERROR,
    };
    err_response(status, error.to_string())
}

/// GET /api/alert_dismissals
pub async fn list_dismissals(pdb: ProfileDb) -> Result<Json<Vec<Dismissal>>, ApiError> {
    let dismissals = pdb.db.run_blocking(Database::list_dismissals).await;
    dismissals.map(Json).map_err(api_error)
}

/// POST /api/alert_dismissals
pub async fn dismiss_alert(
    pdb: ProfileDb,
    Json(dismissal): Json<NewDismissal>,
) -> Result<(StatusCode, Json<Dismissal>), ApiError> {
    let work = move |db: &Database| db.dismiss_alert(&dismissal);
    let saved = pdb.db.run_blocking(work).await;
    saved
        .map(|dismissal| (StatusCode::CREATED, Json(dismissal)))
        .map_err(api_error)
}

/// DELETE /api/alert_dismissals/:id
pub async fn undo_dismissal(
    pdb: ProfileDb,
    Path(id): Path<String>,
) -> Result<StatusCode, ApiError> {
    let work = move |db: &Database| db.undo_dismissal(&id);
    let undone = pdb.db.run_blocking(work).await;
    undone.map(|()| StatusCode::NO_CONTENT).map_err(api_error)
}
