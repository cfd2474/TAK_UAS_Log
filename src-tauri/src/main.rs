//! TAK UAS Log - Backend
//!
//! REST API server for analyzing drone flight logs.
//!
//! Licensed under the GNU Affero General Public License v3.0. See the LICENSE file for details.

mod authority;
mod authority_api;
mod airdata_parser;
mod api;
mod battery_pairs;
mod chat;
mod database;
mod dronedeploy_parser;
mod dronelogbook_parser;
mod crew;
mod crew_api;
mod alerts;
mod defects;
mod equipment;
mod import_row;
mod flight_details;
mod health;
mod metar;
mod litchi_parser;
mod mcp;
mod mission;
mod mission_api;
mod models;
mod parser;
mod pilots;
mod place;
mod plugins;
mod profile_auth;
mod profile_lockout;
mod alert_api;
mod defect_api;
mod equipment_api;
mod metar_client;
mod weather_api;
mod weather_worker;
mod health_api;
mod pilot_api;
mod risk;
mod risk_api;
mod server;
mod session_store;
mod update_check;
mod upload;
mod version;
mod web_import;

// ============================================================================
// WEB SERVER MODE
// ============================================================================

async fn run_web() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("debug")).init();

    let data_dir = std::env::var("DATA_DIR")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|_| {
            dirs::data_dir()
                .unwrap_or_else(|| std::path::PathBuf::from("/data"))
                .join("drone-logbook")
        });

    log::info!("Data directory: {:?}", data_dir);

    if let Err(e) = crate::battery_pairs::ensure_battery_pair_file(&data_dir) {
        log::warn!("Failed to initialize battery-pair.json: {}", e);
    } else {
        let pairs = crate::battery_pairs::load_battery_pairs(&data_dir);
        log::info!("Loaded {} battery pair definitions", pairs.len());
    }

    if let Err(e) = server::start_server(data_dir).await {
        log::error!("Server failed: {}", e);
        std::process::exit(1);
    }
}

// ============================================================================
// MAIN ENTRY POINT
// ============================================================================

fn main() {
    tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .unwrap()
        .block_on(run_web());
}
