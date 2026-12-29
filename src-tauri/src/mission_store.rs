//! The mission type of each flight of one profile.

use super::flight_record::FlightRecords;
use super::{Database, DatabaseError};
use crate::mission::Mission;

pub(super) const MISSIONS: FlightRecords = FlightRecords {
    table: "flight_mission",
    column: "mission",
};

impl Database {
    /// Set or remove the mission type of a flight. Returns it as saved.
    pub fn set_mission(
        &self,
        flight_id: i64,
        mission: Option<Mission>,
    ) -> Result<Option<Mission>, DatabaseError> {
        let mission = mission.map(Mission::validated).transpose();
        let mission = mission.map_err(DatabaseError::InvalidMission)?;
        MISSIONS.save(&self.conn.lock().unwrap(), flight_id, mission.as_ref())?;
        Ok(mission)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::FlightMetadata;
    use serde_json::{json, Value};

    fn open() -> (tempfile::TempDir, Database) {
        let dir = tempfile::tempdir().unwrap();
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        (dir, db)
    }

    fn add_flight(db: &Database, id: i64, hash: Option<&str>) {
        let flight: FlightMetadata = serde_json::from_value(json!({
            "id": id, "file_name": "a.csv", "display_name": "a", "file_hash": hash,
            "duration_secs": 60.0, "start_time": "2026-01-05T10:00:00Z",
            "drone_model": "Model", "drone_serial": "air1", "battery_serial": "bat1",
            "point_count": 0, "photo_count": 0, "video_count": 0,
        }))
        .unwrap();
        db.insert_flight(&flight).unwrap();
    }

    fn set(db: &Database, flight: i64, mission: Value) -> Result<Option<Mission>, DatabaseError> {
        db.set_mission(flight, serde_json::from_value(mission).unwrap())
    }

    /// As one flight and as the list show it.
    fn shown(db: &Database, flight: i64) -> Value {
        let one = db.get_flight_by_id(flight).unwrap().mission;
        let listed = db.get_all_flights().unwrap();
        assert_eq!(listed.iter().find(|f| f.id == flight).unwrap().mission, one);
        json!(one)
    }

    #[test]
    fn a_mission_type_is_set_changed_and_removed() {
        let (_dir, db) = open();
        add_flight(&db, 1, Some("h1"));
        add_flight(&db, 2, Some("h2"));
        assert_eq!(shown(&db, 1), Value::Null);
        for simple in [json!({"type": "incident"}), json!({"type": "training"})] {
            set(&db, 1, simple.clone()).unwrap();
            assert_eq!(shown(&db, 1), simple);
        }
        set(
            &db,
            1,
            json!({"type": "other", "text": "  Public   event "}),
        )
        .unwrap();
        let other = json!({"type": "other", "text": "Public event"});
        assert_eq!(shown(&db, 1), other);
        assert_eq!(shown(&db, 2), Value::Null);
        for text in [" ".to_owned(), "é".repeat(201)] {
            assert!(matches!(
                set(&db, 1, json!({"type": "other", "text": text})),
                Err(DatabaseError::InvalidMission(_))
            ));
        }
        assert!(matches!(
            set(&db, 9, json!({"type": "incident"})),
            Err(DatabaseError::FlightNotFound(9))
        ));
        assert_eq!(shown(&db, 1), other);
        set(&db, 1, Value::Null).unwrap();
        assert_eq!(shown(&db, 1), Value::Null);
    }

    #[test]
    fn it_returns_with_the_log_and_with_a_backup() {
        let (dir, db) = open();
        let incident = json!({"type": "incident"});
        add_flight(&db, 1, Some("h1"));
        add_flight(&db, 2, None);
        for flight in [1, 2] {
            set(&db, flight, incident.clone()).unwrap();
        }
        let backup = dir.path().join("test.backup");
        db.export_backup(&backup).unwrap();
        for flight in [1, 2] {
            db.delete_flight(flight).unwrap();
        }
        add_flight(&db, 7, Some("h1"));
        assert_eq!(shown(&db, 7), incident);
        set(&db, 7, json!({"type": "training"})).unwrap();

        // The backup brings back flight 1 in place of 7.
        db.import_backup(&backup).unwrap();
        let (_other_dir, other) = open();
        other.import_backup(&backup).unwrap();
        for db in [&db, &other] {
            assert_eq!(shown(db, 1), incident);
            assert_eq!(shown(db, 2), incident);
        }
    }
}
