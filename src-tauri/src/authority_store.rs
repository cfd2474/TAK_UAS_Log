//! The flight authority of each flight of one profile.

use super::flight_record::FlightRecords;
use super::{Database, DatabaseError};
use crate::authority::Authority;

pub(super) const AUTHORITIES: FlightRecords = FlightRecords {
    table: "flight_authority",
    column: "authority",
};

impl Database {
    /// Set or remove the flight authority of a flight. Returns it as saved.
    pub fn set_authority(
        &self,
        flight_id: i64,
        authority: Option<Authority>,
    ) -> Result<Option<Authority>, DatabaseError> {
        let authority = authority.map(Authority::validated).transpose();
        let authority = authority.map_err(DatabaseError::InvalidAuthority)?;
        AUTHORITIES.save(&self.conn.lock().unwrap(), flight_id, authority.as_ref())?;
        Ok(authority)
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

    fn add_flight(db: &Database, id: i64, hash: &str) {
        let flight: FlightMetadata = serde_json::from_value(json!({
            "id": id, "file_name": "a.csv", "display_name": "a", "file_hash": hash,
            "duration_secs": 60.0, "start_time": "2026-01-05T10:00:00Z",
            "drone_model": "Model", "drone_serial": "air1", "battery_serial": "bat1",
            "point_count": 0, "photo_count": 0, "video_count": 0,
        }))
        .unwrap();
        db.insert_flight(&flight).unwrap();
    }

    fn set(
        db: &Database,
        flight: i64,
        authority: Value,
    ) -> Result<Option<Authority>, DatabaseError> {
        db.set_authority(flight, serde_json::from_value(authority).unwrap())
    }

    /// As one flight and as the list show it.
    fn shown(db: &Database, flight: i64) -> Value {
        let one = db.get_flight_by_id(flight).unwrap().authority;
        let listed = db.get_all_flights().unwrap();
        let listed = listed.iter().find(|f| f.id == flight).unwrap();
        assert_eq!(listed.authority, one);
        json!(one)
    }

    #[test]
    fn an_authority_is_set_changed_and_removed() {
        let (_dir, db) = open();
        add_flight(&db, 1, "h1");
        assert_eq!(shown(&db, 1), Value::Null);
        // "none" is an answer, unlike no value.
        for simple in ["part107", "part91", "coa", "cow", "sgi", "none"] {
            set(&db, 1, json!({"type": simple})).unwrap();
            assert_eq!(shown(&db, 1), json!({"type": simple}));
        }
        set(&db, 1, json!({"type": "other", "text": "  Part   137 "})).unwrap();
        let other = json!({"type": "other", "text": "Part 137"});
        assert_eq!(shown(&db, 1), other);
        for text in [" ".to_owned(), "é".repeat(201)] {
            assert!(matches!(
                set(&db, 1, json!({"type": "other", "text": text})),
                Err(DatabaseError::InvalidAuthority(_))
            ));
        }
        assert!(matches!(
            set(&db, 9, json!({"type": "coa"})),
            Err(DatabaseError::FlightNotFound(9))
        ));
        assert_eq!(shown(&db, 1), other);
        set(&db, 1, Value::Null).unwrap();
        assert_eq!(shown(&db, 1), Value::Null);
    }

    #[test]
    fn it_returns_with_the_log_and_with_a_backup_beside_the_mission_type() {
        let (dir, db) = open();
        let coa = json!({"type": "coa"});
        add_flight(&db, 1, "h1");
        set(&db, 1, coa.clone()).unwrap();
        db.set_mission(1, Some(crate::mission::Mission::Training))
            .unwrap();
        let backup = dir.path().join("test.backup");
        db.export_backup(&backup).unwrap();
        db.delete_flight(1).unwrap();
        add_flight(&db, 7, "h1");
        assert_eq!(shown(&db, 7), coa);

        let (_other_dir, other) = open();
        other.import_backup(&backup).unwrap();
        assert_eq!(shown(&other, 1), coa);
        assert_eq!(
            other.get_flight_by_id(1).unwrap().mission,
            Some(crate::mission::Mission::Training)
        );
    }
}
