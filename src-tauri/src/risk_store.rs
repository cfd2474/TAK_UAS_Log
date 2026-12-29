//! The risk assessment of each flight of one profile.

use super::flight_record::FlightRecords;
use super::{Database, DatabaseError};
use crate::risk::{Risk, RiskEntry, RiskLimits};
use chrono::Utc;
use std::collections::HashMap;

pub(super) const RISKS: FlightRecords = FlightRecords {
    table: "flight_risk",
    column: "risk",
};

/// Set by the web app as `{"medium": 20, "high": 35}`, or blank for none.
const LIMITS_SETTING: &str = "frat_limits";

impl Database {
    /// Set or remove the risk assessment of a flight. Returns it as saved.
    pub fn set_risk(
        &self,
        flight_id: i64,
        entry: Option<&RiskEntry>,
    ) -> Result<Option<Risk>, DatabaseError> {
        let entry = entry.map(RiskEntry::validated).transpose();
        let entry = entry.map_err(DatabaseError::InvalidRisk)?;
        let limits = self.get_setting(LIMITS_SETTING)?;
        let limits = limits.and_then(|json| RiskLimits::from_setting(&json));
        let conn = self.conn.lock().unwrap();
        let saved: HashMap<i64, Risk> = RISKS.load(&conn)?;
        let now = Utc::now().timestamp_millis();
        let risk = entry.map(|entry| Risk::new(entry, saved.get(&flight_id), limits, now));
        RISKS.save(&conn, flight_id, risk.as_ref())?;
        Ok(risk)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::FlightMetadata;
    use crate::risk::RiskLevel;
    use serde_json::json;

    fn open() -> (tempfile::TempDir, Database) {
        let dir = tempfile::tempdir().unwrap();
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        (dir, db)
    }

    fn add_flight(db: &Database, id: i64) {
        let flight: FlightMetadata = serde_json::from_value(json!({
            "id": id, "file_name": "a.csv", "display_name": "a", "file_hash": "h1",
            "duration_secs": 60.0, "start_time": "2026-01-05T10:00:00Z",
            "drone_model": "Model", "drone_serial": "air1", "battery_serial": "bat1",
            "point_count": 0, "photo_count": 0, "video_count": 0,
        }))
        .unwrap();
        db.insert_flight(&flight).unwrap();
    }

    fn entry(score: u32, notes: &str, approved_by: &str) -> RiskEntry {
        RiskEntry {
            score,
            notes: notes.into(),
            approved_by: approved_by.into(),
        }
    }

    /// As one flight and as the list show it.
    fn shown(db: &Database, flight: i64) -> Option<Risk> {
        let one = db.get_flight_by_id(flight).unwrap().risk;
        let listed = db.get_all_flights().unwrap();
        assert_eq!(listed.iter().find(|f| f.id == flight).unwrap().risk, one);
        one
    }

    #[test]
    fn a_score_is_kept_with_the_level_of_its_time() {
        let (dir, db) = open();
        add_flight(&db, 1);
        db.set_setting(LIMITS_SETTING, r#"{"medium":20,"high":35}"#)
            .unwrap();
        let first = db
            .set_risk(1, Some(&entry(24, " Spotter\nadded ", "  A.  Chief ")))
            .unwrap()
            .unwrap();
        assert_eq!(first.entry, entry(24, "Spotter\nadded", "A. Chief"));
        assert_eq!(first.level, Some(RiskLevel::Medium));
        assert_eq!(shown(&db, 1), Some(first.clone()));

        // Other limits do not rewrite what was recorded.
        db.set_setting(LIMITS_SETTING, r#"{"medium":5,"high":10}"#)
            .unwrap();
        assert_eq!(shown(&db, 1), Some(first.clone()));
        let backup = dir.path().join("test.backup");
        db.export_backup(&backup).unwrap();
        let second = db.set_risk(1, Some(&entry(25, "", ""))).unwrap().unwrap();
        assert_eq!(second.level, Some(RiskLevel::High));

        for bad in [
            entry(1_001, "", ""),
            entry(1, &"é".repeat(2_001), ""),
            entry(1, "", &"é".repeat(201)),
        ] {
            assert!(matches!(
                db.set_risk(1, Some(&bad)),
                Err(DatabaseError::InvalidRisk(_))
            ));
        }
        assert!(matches!(
            db.set_risk(9, None),
            Err(DatabaseError::FlightNotFound(9))
        ));
        assert_eq!(shown(&db, 1), Some(second.clone()));

        // It returns with the log, and with a backup.
        db.delete_flight(1).unwrap();
        add_flight(&db, 7);
        assert_eq!(shown(&db, 7), Some(second));
        db.import_backup(&backup).unwrap();
        assert_eq!(shown(&db, 1), Some(first));
        db.set_risk(1, None).unwrap();
        assert_eq!(shown(&db, 1), None);
    }
}
