//! Defects of one profile. The history is only ever added to, so the latest
//! entry is the single source of a defect's stage and severity.

use super::equipment_store::{all, in_transaction};
use super::{Database, DatabaseError};
use crate::defects::{
    Defect, DefectDetails, DefectEvent, DefectSeverity, DefectStage, DefectUpdate, NewDefect,
};
use crate::equipment::{EquipmentKey, EquipmentType};
use chrono::{NaiveDate, Utc};
use duckdb::{params, Connection, OptionalExt};
use std::path::Path;

/// `flight_hash` finds the flight again when its log is imported once more,
/// which gives it a new id.
pub(super) const CREATE_TABLES: &str = "CREATE TABLE IF NOT EXISTS defects (
    id             VARCHAR PRIMARY KEY,
    equipment_type VARCHAR NOT NULL,
    serial         VARCHAR NOT NULL,
    title          VARCHAR NOT NULL,
    occurred_on    DATE NOT NULL,
    flight_id      BIGINT,
    flight_hash    VARCHAR
);
CREATE TABLE IF NOT EXISTS defect_events (
    id          VARCHAR PRIMARY KEY,
    defect_id   VARCHAR NOT NULL,
    recorded_at BIGINT NOT NULL,         -- UTC milliseconds, unique within a defect
    stage       VARCHAR NOT NULL,
    severity    VARCHAR NOT NULL,
    note        VARCHAR NOT NULL,
    author      VARCHAR NOT NULL
);";

const SELECT_EVENTS: &str = r"
SELECT d.id, d.equipment_type, d.serial, d.title, d.occurred_on::VARCHAR,
       coalesce(same.id, again.id), e.recorded_at, e.stage, e.severity, e.note, e.author
FROM defects d
JOIN defect_events e ON e.defect_id = d.id
LEFT JOIN flights same ON same.id = d.flight_id
LEFT JOIN flights again ON again.file_hash = d.flight_hash
WHERE ? IS NULL OR d.id = ?
ORDER BY d.occurred_on DESC, d.id, e.recorded_at";

/// Add a backup's defects. The backup wins for what can be corrected; its
/// history is added to the one that is here.
pub(super) fn restore(
    conn: &Connection,
    defects: &Path,
    events: &Path,
) -> Result<(), DatabaseError> {
    in_transaction(conn, || {
        conn.execute(
            "INSERT OR REPLACE INTO defects BY NAME SELECT * FROM read_parquet(?)",
            params![defects.to_string_lossy().as_ref()],
        )?;
        conn.execute(
            "INSERT OR IGNORE INTO defect_events BY NAME SELECT * FROM read_parquet(?)",
            params![events.to_string_lossy().as_ref()],
        )?;
        Ok(())
    })
}

fn load(conn: &Connection, id: Option<&str>) -> Result<Vec<Defect>, DatabaseError> {
    let mut defects: Vec<Defect> = Vec::new();
    let mut stmt = conn.prepare(SELECT_EVENTS)?;
    let mut rows = stmt.query(params![id, id])?;
    while let Some(row) = rows.next()? {
        let texts: (String, String, String, String) =
            (row.get(1)?, row.get(4)?, row.get(7)?, row.get(8)?);
        let (Some(kind), Ok(occurred_on), Some(stage), Some(severity)) = (
            EquipmentType::from_name(&texts.0),
            texts.1.parse::<NaiveDate>(),
            DefectStage::from_name(&texts.2),
            DefectSeverity::from_name(&texts.3),
        ) else {
            continue;
        };
        let event = DefectEvent {
            recorded_at: row.get(6)?,
            update: DefectUpdate {
                stage,
                severity,
                note: row.get(9)?,
                author: row.get(10)?,
            },
        };
        let id: String = row.get(0)?;
        match defects.last_mut() {
            Some(defect) if defect.id == id => defect.events.push(event),
            _ => defects.push(Defect {
                id,
                key: EquipmentKey {
                    kind,
                    serial: row.get(2)?,
                },
                details: DefectDetails {
                    title: row.get(3)?,
                    occurred_on,
                    flight_id: row.get(5)?,
                },
                events: vec![event],
            }),
        }
    }
    Ok(defects)
}

fn load_one(conn: &Connection, id: &str) -> Result<Defect, DatabaseError> {
    let found = load(conn, Some(id))?.pop();
    found.ok_or(DatabaseError::DefectNotFound)
}

fn add_event(
    conn: &Connection,
    defect_id: &str,
    recorded_at: i64,
    update: &DefectUpdate,
) -> Result<(), DatabaseError> {
    conn.execute(
        "INSERT INTO defect_events (id, defect_id, recorded_at, stage, severity, note, author)
         VALUES (?, ?, ?, ?, ?, ?, ?)",
        params![
            uuid::Uuid::new_v4().to_string(),
            defect_id,
            recorded_at,
            update.stage.as_str(),
            update.severity.as_str(),
            update.note,
            update.author
        ],
    )?;
    Ok(())
}

pub(super) fn flight_hash(conn: &Connection, flight_id: Option<i64>) -> Result<Option<String>, DatabaseError> {
    let Some(id) = flight_id else {
        return Ok(None);
    };
    let sql = "SELECT file_hash FROM flights WHERE id = ?";
    conn.query_row(sql, params![id], |row| row.get(0))
        .optional()?
        .ok_or(DatabaseError::FlightNotFound(id))
}

impl Database {
    /// Latest occurrence first.
    pub fn list_defects(&self) -> Result<Vec<Defect>, DatabaseError> {
        load(&self.conn.lock().unwrap(), None)
    }

    pub fn create_defect(&self, new: &NewDefect) -> Result<Defect, DatabaseError> {
        let key = new
            .key
            .validated()
            .map_err(DatabaseError::InvalidEquipment)?;
        let details = new
            .details
            .validated()
            .map_err(DatabaseError::InvalidDefect)?;
        let report = new
            .report
            .validated()
            .map_err(DatabaseError::InvalidDefect)?;
        let conn = self.conn.lock().unwrap();
        if !all(&conn)?.contains_key(&key) {
            return Err(DatabaseError::EquipmentNotFound);
        }
        let hash = flight_hash(&conn, details.flight_id)?;
        let id = uuid::Uuid::new_v4().to_string();
        in_transaction(&conn, || {
            conn.execute(
                "INSERT INTO defects (id, equipment_type, serial, title, occurred_on, flight_id, flight_hash)
                 VALUES (?, ?, ?, ?, ?::DATE, ?, ?)",
                params![
                    id,
                    key.kind.as_str(),
                    key.serial,
                    details.title,
                    details.occurred_on.to_string(),
                    details.flight_id,
                    hash
                ],
            )?;
            add_event(&conn, &id, Utc::now().timestamp_millis(), &report)
        })?;
        load_one(&conn, &id)
    }

    /// Correct the title, date or flight.
    pub fn correct_defect(
        &self,
        id: &str,
        details: &DefectDetails,
    ) -> Result<Defect, DatabaseError> {
        let details = details.validated().map_err(DatabaseError::InvalidDefect)?;
        let conn = self.conn.lock().unwrap();
        let current = load_one(&conn, id)?;
        let hash = flight_hash(&conn, details.flight_id)?;
        in_transaction(&conn, || {
            conn.execute(
                "UPDATE defects SET title = ?, occurred_on = ?::DATE WHERE id = ?",
                params![details.title, details.occurred_on.to_string(), id],
            )?;
            // Without a change, keep the link to a flight that is deleted for now.
            if details.flight_id != current.details.flight_id {
                conn.execute(
                    "UPDATE defects SET flight_id = ?, flight_hash = ? WHERE id = ?",
                    params![details.flight_id, hash, id],
                )?;
            }
            Ok(())
        })?;
        load_one(&conn, id)
    }

    /// Add to the history.
    pub fn update_defect(&self, id: &str, update: &DefectUpdate) -> Result<Defect, DatabaseError> {
        let update = update.validated().map_err(DatabaseError::InvalidDefect)?;
        let conn = self.conn.lock().unwrap();
        let mut defect = load_one(&conn, id)?;
        let last = defect.events.last().ok_or(DatabaseError::DefectNotFound)?;
        if !update.is_news_after(&last.update) {
            return Err(DatabaseError::InvalidDefect(
                "change something or add a note",
            ));
        }
        // Keeps the order, whatever the server's clock does.
        let recorded_at = Utc::now().timestamp_millis().max(last.recorded_at + 1);
        add_event(&conn, id, recorded_at, &update)?;
        defect.events.push(DefectEvent {
            recorded_at,
            update,
        });
        Ok(defect)
    }

    /// Delete a defect and its history, for entries made by mistake.
    pub fn delete_defect(&self, id: &str) -> Result<(), DatabaseError> {
        let conn = self.conn.lock().unwrap();
        load_one(&conn, id)?;
        in_transaction(&conn, || {
            conn.execute("DELETE FROM defect_events WHERE defect_id = ?", params![id])?;
            conn.execute("DELETE FROM defects WHERE id = ?", params![id])?;
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::equipment::EquipmentDetails;
    use crate::models::FlightMetadata;
    use serde_json::{json, Value};
    use DefectSeverity::{Grounded, Major, Minor};
    use DefectStage::{Closed, InRepair, Reported};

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

    fn new_defect(changes: Value) -> NewDefect {
        let mut body = json!({
            "type": "aircraft", "serial": "air1", "title": " Cracked   arm ",
            "occurredOn": "2026-01-05", "stage": "reported", "severity": "major",
            "note": " Left front ", "author": "A. Pilot",
        });
        for (key, value) in changes.as_object().unwrap() {
            body[key] = value.clone();
        }
        serde_json::from_value(body).unwrap()
    }

    fn update(stage: DefectStage, severity: DefectSeverity, note: &str) -> DefectUpdate {
        DefectUpdate {
            stage,
            severity,
            note: note.into(),
            author: String::new(),
        }
    }

    #[test]
    fn a_defect_keeps_its_whole_history() {
        let (_dir, db) = open();
        add_flight(&db, 1, "h1");
        let defect = db
            .create_defect(&new_defect(json!({"flightId": 1})))
            .unwrap();
        assert_eq!(defect.key.serial, "AIR1");
        assert_eq!(defect.details.title, "Cracked arm");
        assert_eq!(defect.details.flight_id, Some(1));
        assert_eq!(defect.events[0].update.note, "Left front");

        db.update_defect(&defect.id, &update(InRepair, Grounded, "Sent out"))
            .unwrap();
        let closed = db
            .update_defect(&defect.id, &update(Closed, Grounded, ""))
            .unwrap();
        assert_eq!(db.list_defects().unwrap(), [closed.clone()]);
        let stages: Vec<_> = closed.events.iter().map(|e| e.update.stage).collect();
        assert_eq!(stages, [Reported, InRepair, Closed]);
        assert!(closed
            .events
            .windows(2)
            .all(|pair| pair[0].recorded_at < pair[1].recorded_at));

        // Nothing new to say.
        assert!(matches!(
            db.update_defect(&defect.id, &update(Closed, Grounded, " ")),
            Err(DatabaseError::InvalidDefect(_))
        ));
        db.delete_defect(&defect.id).unwrap();
        assert!(db.list_defects().unwrap().is_empty());
        for result in [
            db.delete_defect(&defect.id),
            db.update_defect(&defect.id, &update(Closed, Minor, "x"))
                .map(|_| ()),
        ] {
            assert!(matches!(result, Err(DatabaseError::DefectNotFound)));
        }
    }

    #[test]
    fn entries_are_checked() {
        let (_dir, db) = open();
        add_flight(&db, 1, "h1");
        let long = |chars: usize| "é".repeat(chars);
        for bad in [
            json!({"title": "  "}),
            json!({"title": long(201)}),
            json!({"note": long(2_001)}),
            json!({"author": long(201)}),
        ] {
            assert!(matches!(
                db.create_defect(&new_defect(bad)),
                Err(DatabaseError::InvalidDefect(_))
            ));
        }
        assert!(matches!(
            db.create_defect(&new_defect(json!({"serial": "other"}))),
            Err(DatabaseError::EquipmentNotFound)
        ));
        assert!(matches!(
            db.create_defect(&new_defect(json!({"flightId": 9}))),
            Err(DatabaseError::FlightNotFound(9))
        ));
        assert!(db.list_defects().unwrap().is_empty());
        db.create_defect(&new_defect(
            json!({"title": long(200), "note": long(2_000)}),
        ))
        .unwrap();
    }

    #[test]
    fn the_flight_is_found_again_after_its_log_is_imported_again() {
        let (_dir, db) = open();
        // Keeps the aircraft listed while it has no flight.
        add_flight(&db, 1, "h1");
        add_flight(&db, 2, "h2");
        let defect = db
            .create_defect(&new_defect(json!({"flightId": 1})))
            .unwrap();
        db.delete_flight(1).unwrap();
        let mut details = db.list_defects().unwrap()[0].details.clone();
        assert_eq!(details.flight_id, None);

        // Correcting the title in the meantime does not lose the link.
        details.title = "Broken arm".into();
        db.correct_defect(&defect.id, &details).unwrap();
        add_flight(&db, 7, "h1");
        let mut details = db.list_defects().unwrap()[0].details.clone();
        assert_eq!(
            (details.title.as_str(), details.flight_id),
            ("Broken arm", Some(7))
        );

        details.flight_id = Some(2);
        let moved = db.correct_defect(&defect.id, &details).unwrap();
        assert_eq!(moved.details, details);
        details.flight_id = None;
        let unlinked = db.correct_defect(&defect.id, &details).unwrap();
        assert_eq!(unlinked.details.flight_id, None);
        assert_eq!(unlinked.events, defect.events);
    }

    #[test]
    fn a_backup_restores_defects_and_joins_the_histories() {
        let (dir, db) = open();
        let spare = new_defect(json!({"type": "battery", "serial": "spare"}));
        db.create_equipment(&spare.key, &EquipmentDetails::default())
            .unwrap();
        let defect = db.create_defect(&spare).unwrap();
        let backup = dir.path().join("test.backup");
        db.export_backup(&backup).unwrap();
        let later = db
            .update_defect(&defect.id, &update(Closed, Major, ""))
            .unwrap();

        db.import_backup(&backup).unwrap();
        assert_eq!(db.list_defects().unwrap(), [later]);
        let (_other_dir, other) = open();
        for _ in 0..2 {
            other.import_backup(&backup).unwrap();
            assert_eq!(other.list_defects().unwrap(), [defect.clone()]);
        }
    }
}
