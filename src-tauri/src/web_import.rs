//! Import one log file into a profile. Shared by the browser upload handler
//! and the device upload API.

use std::path::{Path, PathBuf};

use crate::dronelogbook_parser::REIMPORTED_TAG;
use crate::parser::{LogParser, ParserError};
use crate::server::{compute_file_hash, copy_uploaded_file_web, ProfileDb};

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum ImportSource {
    Browser,
    /// Sent with an upload key by the app that recorded the flight.
    Device,
}

pub enum ImportOutcome {
    Imported {
        flight_id: i64,
        point_count: usize,
        file_hash: Option<String>,
    },
    Duplicate {
        message: String,
        file_hash: Option<String>,
    },
    ParseFailed(ParserError),
    FlightNotSaved(String),
    TelemetryNotSaved {
        message: String,
        file_hash: Option<String>,
    },
}

/// Where to keep a copy of the original file, or `None` when that is disabled.
fn keep_folder(pdb: &ProfileDb, config: &serde_json::Value) -> Option<PathBuf> {
    let enabled = std::env::var("KEEP_UPLOADED_FILES")
        .map(|v| v.to_lowercase() == "true" || v == "1")
        .unwrap_or_else(|_| {
            config
                .get("keep_uploaded_files")
                .and_then(|v| v.as_bool())
                .unwrap_or(false)
        });
    enabled.then(|| {
        config
            .get("uploaded_files_path")
            .and_then(|v| v.as_str())
            .map(PathBuf::from)
            .unwrap_or_else(|| pdb.default_upload_folder())
    })
}

fn keep_copy(folder: Option<&PathBuf>, path: &Path, name: &str, file_hash: Option<&str>) {
    if let Some(folder) = folder {
        if let Err(e) = copy_uploaded_file_web(&path.to_path_buf(), folder, name, file_hash) {
            log::warn!("Failed to copy uploaded file: {}", e);
        }
    }
}

pub async fn import_file(
    pdb: &ProfileDb,
    path: &Path,
    file_name: &str,
    source: ImportSource,
) -> ImportOutcome {
    let import_start = std::time::Instant::now();
    log::info!("Importing uploaded log file: {}", file_name);

    let config = crate::models::load_profile_config(&pdb.config_path());
    let keep = keep_folder(pdb, &config);

    let mut parse_result = match LogParser::new(&pdb.db).parse_log(path).await {
        Ok(result) => result,
        Err(ParserError::AlreadyImported(matching_flight)) => {
            let file_hash = compute_file_hash(path).ok();
            keep_copy(keep.as_ref(), path, file_name, file_hash.as_deref());
            return ImportOutcome::Duplicate {
                message: format!(
                    "This flight log has already been imported (matches: {})",
                    matching_flight
                ),
                file_hash,
            };
        }
        Err(e) => {
            log::error!("Failed to parse log {}: {}", file_name, e);
            return ImportOutcome::ParseFailed(e);
        }
    };
    if source == ImportSource::Device {
        // A device writes this format for new flights, not earlier exports.
        parse_result.tags.retain(|tag| tag != REIMPORTED_TAG);
    }
    let file_hash = parse_result.metadata.file_hash.clone();
    keep_copy(keep.as_ref(), path, file_name, file_hash.as_deref());

    // Check for duplicate flight based on signature (drone_serial + battery_serial + start_time)
    if let Some(matching_flight) = pdb
        .db
        .is_duplicate_flight(
            parse_result.metadata.drone_serial.as_deref(),
            parse_result.metadata.battery_serial.as_deref(),
            parse_result.metadata.start_time,
        )
        .unwrap_or(None)
    {
        log::info!(
            "Skipping duplicate flight (signature match): {} - matches flight '{}' in database",
            file_name,
            matching_flight
        );
        return ImportOutcome::Duplicate {
            message: format!(
                "Duplicate flight: matches '{}' (same drone, battery, and start time)",
                matching_flight
            ),
            file_hash,
        };
    }

    let flight_id = match pdb
        .db
        .insert_flight_async(parse_result.metadata.clone())
        .await
    {
        Ok(id) => id,
        Err(e) => return ImportOutcome::FlightNotSaved(format!("Failed to insert flight: {}", e)),
    };

    let point_count = match pdb
        .db
        .bulk_insert_telemetry_async(flight_id, std::mem::take(&mut parse_result.points))
        .await
    {
        Ok(count) => count,
        Err(e) => {
            log::error!(
                "Failed to insert telemetry for flight {}: {}. Cleaning up.",
                flight_id,
                e
            );
            if let Err(cleanup_err) = pdb.db.delete_flight_async(flight_id).await {
                log::error!("Failed to clean up flight {}: {}", flight_id, cleanup_err);
            }
            return ImportOutcome::TelemetryNotSaved {
                message: format!("Failed to insert telemetry data: {}", e),
                file_hash,
            };
        }
    };

    // Smart tags, manual tags, profile tags, notes, color, messages and
    // customization restore.
    crate::parser::run_post_import_steps(&pdb.db, flight_id, &parse_result, &config, &pdb.profile)
        .await;

    log::info!(
        "Successfully imported flight {} with {} points in {:.1}s",
        flight_id,
        point_count,
        import_start.elapsed().as_secs_f64()
    );
    ImportOutcome::Imported {
        flight_id,
        point_count,
        file_hash,
    }
}
