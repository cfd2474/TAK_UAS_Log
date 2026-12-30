//! REST handlers for the equipment list of the open profile.

use axum::{extract::Path, http::StatusCode, Json};

use serde::Deserialize;

use crate::database::{Database, DatabaseError};
use crate::equipment::{Equipment, EquipmentDetails, EquipmentKey, EquipmentType, NewEquipment};
use crate::import_row::ImportRow;
use crate::server::{err_response, ErrorResponse, ProfileDb};

const MAX_ITEMS_PER_IMPORT: usize = 5_000;

type ApiError = (StatusCode, Json<ErrorResponse>);

fn api_error(error: DatabaseError) -> ApiError {
    let status = match error {
        DatabaseError::InvalidEquipment(_) => StatusCode::BAD_REQUEST,
        DatabaseError::EquipmentNotFound => StatusCode::NOT_FOUND,
        DatabaseError::EquipmentExists | DatabaseError::EquipmentHasFlights(_) => {
            StatusCode::CONFLICT
        }
        _ => StatusCode::INTERNAL_SERVER_ERROR,
    };
    err_response(status, error.to_string())
}

/// GET /api/equipment
pub async fn list_equipment(pdb: ProfileDb) -> Result<Json<Vec<Equipment>>, ApiError> {
    let items = pdb.db.run_blocking(Database::list_equipment).await;
    items.map(Json).map_err(api_error)
}

/// POST /api/equipment
pub async fn create_equipment(
    pdb: ProfileDb,
    Json(item): Json<NewEquipment>,
) -> Result<(StatusCode, Json<Equipment>), ApiError> {
    let work = move |db: &Database| db.create_equipment(&item.key, &item.details);
    let created = pdb.db.run_blocking(work).await;
    created
        .map(|item| (StatusCode::CREATED, Json(item)))
        .map_err(api_error)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportEquipment {
    items: Vec<NewEquipment>,
    /// Only report what the import would do.
    #[serde(default)]
    dry_run: bool,
}

/// POST /api/equipment/import
pub async fn import_equipment(
    pdb: ProfileDb,
    Json(request): Json<ImportEquipment>,
) -> Result<Json<Vec<ImportRow>>, ApiError> {
    if request.items.len() > MAX_ITEMS_PER_IMPORT {
        let message = format!("Import up to {MAX_ITEMS_PER_IMPORT} items at once");
        return Err(err_response(StatusCode::BAD_REQUEST, message));
    }
    let work = move |db: &Database| db.import_equipment(&request.items, request.dry_run);
    pdb.db.run_blocking(work).await.map(Json).map_err(api_error)
}

/// PUT /api/equipment/:type/:serial
pub async fn update_equipment(
    pdb: ProfileDb,
    Path((kind, serial)): Path<(EquipmentType, String)>,
    Json(details): Json<EquipmentDetails>,
) -> Result<Json<Equipment>, ApiError> {
    let key = EquipmentKey { kind, serial };
    let work = move |db: &Database| db.update_equipment(&key, &details);
    pdb.db.run_blocking(work).await.map(Json).map_err(api_error)
}

/// DELETE /api/equipment/:type/:serial
pub async fn delete_equipment(
    pdb: ProfileDb,
    Path((kind, serial)): Path<(EquipmentType, String)>,
) -> Result<StatusCode, ApiError> {
    let key = EquipmentKey { kind, serial };
    let work = move |db: &Database| db.delete_equipment(&key);
    let deleted = pdb.db.run_blocking(work).await;
    deleted.map(|()| StatusCode::NO_CONTENT).map_err(api_error)
}
