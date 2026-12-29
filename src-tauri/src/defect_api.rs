//! REST handlers for equipment defects of the open profile.

use axum::{extract::Path, http::StatusCode, Json};

use crate::database::{Database, DatabaseError};
use crate::defects::{Defect, DefectDetails, DefectUpdate, NewDefect};
use crate::server::{err_response, ErrorResponse, ProfileDb};

type ApiError = (StatusCode, Json<ErrorResponse>);

fn api_error(error: DatabaseError) -> ApiError {
    let status = match error {
        DatabaseError::InvalidDefect(_) | DatabaseError::InvalidEquipment(_) => {
            StatusCode::BAD_REQUEST
        }
        DatabaseError::DefectNotFound
        | DatabaseError::EquipmentNotFound
        | DatabaseError::FlightNotFound(_) => StatusCode::NOT_FOUND,
        _ => StatusCode::INTERNAL_SERVER_ERROR,
    };
    err_response(status, error.to_string())
}

/// GET /api/defects
pub async fn list_defects(pdb: ProfileDb) -> Result<Json<Vec<Defect>>, ApiError> {
    let defects = pdb.db.run_blocking(Database::list_defects).await;
    defects.map(Json).map_err(api_error)
}

/// POST /api/defects
pub async fn create_defect(
    pdb: ProfileDb,
    Json(defect): Json<NewDefect>,
) -> Result<(StatusCode, Json<Defect>), ApiError> {
    let work = move |db: &Database| db.create_defect(&defect);
    let created = pdb.db.run_blocking(work).await;
    created
        .map(|defect| (StatusCode::CREATED, Json(defect)))
        .map_err(api_error)
}

/// PUT /api/defects/:id
pub async fn correct_defect(
    pdb: ProfileDb,
    Path(id): Path<String>,
    Json(details): Json<DefectDetails>,
) -> Result<Json<Defect>, ApiError> {
    let work = move |db: &Database| db.correct_defect(&id, &details);
    pdb.db.run_blocking(work).await.map(Json).map_err(api_error)
}

/// POST /api/defects/:id/events
pub async fn update_defect(
    pdb: ProfileDb,
    Path(id): Path<String>,
    Json(update): Json<DefectUpdate>,
) -> Result<Json<Defect>, ApiError> {
    let work = move |db: &Database| db.update_defect(&id, &update);
    pdb.db.run_blocking(work).await.map(Json).map_err(api_error)
}

/// DELETE /api/defects/:id
pub async fn delete_defect(pdb: ProfileDb, Path(id): Path<String>) -> Result<StatusCode, ApiError> {
    let work = move |db: &Database| db.delete_defect(&id);
    let deleted = pdb.db.run_blocking(work).await;
    deleted.map(|()| StatusCode::NO_CONTENT).map_err(api_error)
}
