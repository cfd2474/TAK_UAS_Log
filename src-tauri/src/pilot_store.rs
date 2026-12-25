//! Pilot records of one profile, and the pilot linked to each flight.
//!
//! A record stays until a user deletes it: deleting flights never removes one.

use super::{Database, DatabaseError};
use crate::pilots::{Pilot, PilotDetails, PilotListEntry};
use duckdb::{params, Connection};
use std::collections::HashMap;
use std::path::Path;

pub(super) const CREATE_TABLE: &str = "CREATE TABLE IF NOT EXISTS pilots (
    id         VARCHAR PRIMARY KEY,
    name       VARCHAR NOT NULL,
    pilot_id   VARCHAR NOT NULL,
    agency     VARCHAR NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE flight_customizations ADD COLUMN IF NOT EXISTS pilot_ref VARCHAR;";

fn read_pilots(conn: &Connection, source: &str) -> Result<Vec<Pilot>, DatabaseError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT id, name, pilot_id, agency FROM {source} ORDER BY lower(agency), lower(name), lower(pilot_id)"
    ))?;
    let pilots = stmt
        .query_map([], |row| {
            Ok(Pilot {
                id: row.get(0)?,
                details: PilotDetails {
                    name: row.get(1)?,
                    pilot_id: row.get(2)?,
                    agency: row.get(3)?,
                },
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(pilots)
}

fn all(conn: &Connection) -> Result<Vec<Pilot>, DatabaseError> {
    read_pilots(conn, "pilots")
}

fn insert(conn: &Connection, pilot: &Pilot) -> Result<(), DatabaseError> {
    let d = &pilot.details;
    conn.execute(
        "INSERT INTO pilots (id, name, pilot_id, agency) VALUES (?, ?, ?, ?)",
        params![pilot.id, d.name, d.pilot_id, d.agency],
    )?;
    Ok(())
}

fn new_pilot(details: PilotDetails) -> Pilot {
    Pilot {
        id: uuid::Uuid::new_v4().to_string(),
        details,
    }
}

pub(super) fn by_id(conn: &Connection) -> Result<HashMap<String, Pilot>, DatabaseError> {
    let pilots = all(conn)?.into_iter();
    Ok(pilots.map(|p| (p.id.clone(), p)).collect())
}

/// The record for the pilot named in a log, added to the list if new. Existing
/// records win over the log, so corrections made here are not undone.
pub(super) fn find_or_create(
    conn: &Connection,
    details: &PilotDetails,
) -> Result<String, DatabaseError> {
    let known = all(conn)?;
    let Some(pilot) = known.into_iter().find(|p| p.details.same_pilot(details)) else {
        let pilot = new_pilot(details.clone());
        insert(conn, &pilot)?;
        return Ok(pilot.id);
    };
    if pilot.details.name.is_empty() && !details.name.is_empty() {
        conn.execute(
            "UPDATE pilots SET name = ? WHERE id = ?",
            params![details.name, pilot.id],
        )?;
    }
    Ok(pilot.id)
}

/// Put back the pilot a user chose for a flight that was deleted and imported
/// again. An empty saved value means the user removed the pilot.
pub(super) fn apply_saved_choice(
    conn: &Connection,
    flight_id: i64,
    file_hash: &str,
) -> Result<(), DatabaseError> {
    conn.execute(
        "UPDATE flights SET pilot_ref = NULLIF(c.pilot_ref, '') FROM flight_customizations c
         WHERE flights.id = ? AND c.file_hash = ? AND c.pilot_ref IS NOT NULL
           AND (c.pilot_ref = '' OR c.pilot_ref IN (SELECT id FROM pilots))",
        params![flight_id, file_hash],
    )?;
    Ok(())
}

/// Add a backup's pilots after its flights and customizations are restored.
/// Someone already listed under another record ID keeps the current record.
pub(super) fn restore(conn: &Connection, parquet: &Path) -> Result<(), DatabaseError> {
    let path = parquet.to_string_lossy().replace('\'', "''");
    for pilot in read_pilots(conn, &format!("read_parquet('{path}')"))? {
        let known = all(conn)?;
        if known.iter().any(|p| p.id == pilot.id) {
            continue;
        }
        let same = known.iter().find(|p| p.details.same_pilot(&pilot.details));
        let Some(current) = same else {
            insert(conn, &pilot)?;
            continue;
        };
        for table in ["flights", "flight_customizations"] {
            conn.execute(
                &format!("UPDATE {table} SET pilot_ref = ? WHERE pilot_ref = ?"),
                params![current.id, pilot.id],
            )?;
        }
    }
    Ok(())
}

fn require(conn: &Connection, id: &str) -> Result<(), DatabaseError> {
    if all(conn)?.iter().any(|p| p.id == id) {
        Ok(())
    } else {
        Err(DatabaseError::PilotNotFound)
    }
}

/// Clean details that no pilot other than `except` already has.
fn checked(
    conn: &Connection,
    details: &PilotDetails,
    except: Option<&str>,
) -> Result<PilotDetails, DatabaseError> {
    let details = details.validated().map_err(DatabaseError::InvalidPilot)?;
    let taken = all(conn)?
        .iter()
        .any(|p| Some(p.id.as_str()) != except && p.details.same_pilot(&details));
    if taken {
        return Err(DatabaseError::PilotExists);
    }
    Ok(details)
}

impl Database {
    pub fn list_pilots(&self) -> Result<Vec<PilotListEntry>, DatabaseError> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT pilot_ref, COUNT(*) FROM flights WHERE pilot_ref IS NOT NULL GROUP BY pilot_ref",
        )?;
        let counts: HashMap<String, i64> = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<Result<_, _>>()?;
        let pilots = all(&conn)?.into_iter();
        Ok(pilots
            .map(|pilot| PilotListEntry {
                flight_count: counts.get(&pilot.id).copied().unwrap_or(0),
                pilot,
            })
            .collect())
    }

    pub fn create_pilot(&self, details: &PilotDetails) -> Result<Pilot, DatabaseError> {
        let conn = self.conn.lock().unwrap();
        let pilot = new_pilot(checked(&conn, details, None)?);
        insert(&conn, &pilot)?;
        Ok(pilot)
    }

    /// Correct a pilot. All their flights show the change.
    pub fn update_pilot(&self, id: &str, details: &PilotDetails) -> Result<Pilot, DatabaseError> {
        let conn = self.conn.lock().unwrap();
        require(&conn, id)?;
        let details = checked(&conn, details, Some(id))?;
        conn.execute(
            "UPDATE pilots SET name = ?, pilot_id = ?, agency = ? WHERE id = ?",
            params![details.name, details.pilot_id, details.agency, id],
        )?;
        Ok(Pilot {
            id: id.to_owned(),
            details,
        })
    }

    /// Remove a pilot who has no flights.
    pub fn delete_pilot(&self, id: &str) -> Result<(), DatabaseError> {
        let conn = self.conn.lock().unwrap();
        require(&conn, id)?;
        let flights: i64 = conn.query_row(
            "SELECT COUNT(*) FROM flights WHERE pilot_ref = ?",
            params![id],
            |row| row.get(0),
        )?;
        if flights > 0 {
            return Err(DatabaseError::PilotHasFlights(flights));
        }
        conn.execute("DELETE FROM pilots WHERE id = ?", params![id])?;
        Ok(())
    }

    /// Set who flew these flights, or nobody. Changes all of them or none.
    pub fn assign_pilot(
        &self,
        flight_ids: &[i64],
        pilot: Option<&str>,
    ) -> Result<(), DatabaseError> {
        let _workload = self.workload.write();
        let conn = self.conn.lock().unwrap();
        if let Some(id) = pilot {
            require(&conn, id)?;
        }
        conn.execute_batch("BEGIN TRANSACTION")?;
        let result = flight_ids.iter().try_for_each(|&flight_id| {
            let changed = conn.execute(
                "UPDATE flights SET pilot_ref = ? WHERE id = ?",
                params![pilot, flight_id],
            )?;
            if changed == 0 {
                return Err(DatabaseError::FlightNotFound(flight_id));
            }
            Self::save_customization_field(&conn, flight_id, "pilot_ref", Some(pilot.unwrap_or("")))
        });
        let end = if result.is_ok() { "COMMIT" } else { "ROLLBACK" };
        conn.execute_batch(end)?;
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::FlightMetadata;
    use serde_json::json;

    fn open() -> (tempfile::TempDir, Database) {
        let dir = tempfile::tempdir().unwrap();
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        (dir, db)
    }

    fn details(agency: &str, name: &str, id: &str) -> PilotDetails {
        PilotDetails {
            name: name.into(),
            pilot_id: id.into(),
            agency: agency.into(),
        }
    }

    fn add_flight(db: &Database, id: i64, pilot: Option<PilotDetails>) {
        let flight: FlightMetadata = serde_json::from_value(json!({
            "id": id, "file_name": format!("{id}.csv"), "display_name": format!("{id}"),
            "file_hash": format!("hash-{id}"), "duration_secs": 60.0,
            "point_count": 0, "photo_count": 0, "video_count": 0, "pilot": pilot,
        }))
        .unwrap();
        db.insert_flight(&flight).unwrap();
    }

    fn pilot_of(db: &Database, flight: i64) -> Option<PilotDetails> {
        let one = db.get_flight_by_id(flight).unwrap().pilot;
        let listed = db.get_all_flights().unwrap();
        let listed = listed.into_iter().find(|f| f.id == flight).unwrap().pilot;
        assert_eq!(one, listed);
        one.map(|p| p.details)
    }

    #[test]
    fn imports_share_one_record_and_keep_corrections() {
        let (_dir, db) = open();
        add_flight(&db, 1, Some(details("County", "", "107-1")));
        add_flight(&db, 2, Some(details("county", "Jane Do", "107-1")));
        add_flight(&db, 3, None);
        let list = db.list_pilots().unwrap();
        assert_eq!((list.len(), list[0].flight_count), (1, 2));
        assert_eq!(
            pilot_of(&db, 1),
            Some(details("County", "Jane Do", "107-1"))
        );
        assert_eq!(pilot_of(&db, 3), None);

        let fixed = details("County", "Jane Doe", "107-1");
        db.update_pilot(&list[0].pilot.id, &fixed).unwrap();
        add_flight(&db, 4, Some(details("County", "Jane Do", "107-1")));
        for flight in [1, 2, 4] {
            assert_eq!(pilot_of(&db, flight), Some(fixed.clone()));
        }
    }

    #[test]
    fn list_edits_are_checked() {
        let (_dir, db) = open();
        let jane = db.create_pilot(&details("County", "Jane", "1")).unwrap();
        let bob = db.create_pilot(&details("County", "Bob", "2")).unwrap();
        let taken = details("COUNTY", "Someone", "1");
        assert!(matches!(
            db.create_pilot(&taken),
            Err(DatabaseError::PilotExists)
        ));
        assert!(matches!(
            db.update_pilot(&bob.id, &taken),
            Err(DatabaseError::PilotExists)
        ));
        db.update_pilot(&jane.id, &details("County", "JANE", "1"))
            .unwrap();
        assert!(matches!(
            db.update_pilot("missing", &taken),
            Err(DatabaseError::PilotNotFound)
        ));

        add_flight(&db, 1, None);
        db.assign_pilot(&[1], Some(&jane.id)).unwrap();
        assert!(matches!(
            db.delete_pilot(&jane.id),
            Err(DatabaseError::PilotHasFlights(1))
        ));
        db.assign_pilot(&[1], None).unwrap();
        db.delete_pilot(&jane.id).unwrap();
        db.delete_pilot(&bob.id).unwrap();
        assert!(db.list_pilots().unwrap().is_empty());
    }

    #[test]
    fn assignment_is_all_or_nothing_and_survives_reimport() {
        let (_dir, db) = open();
        let jane = details("County", "Jane", "1");
        let bob = db.create_pilot(&details("City", "Bob", "2")).unwrap();
        add_flight(&db, 1, Some(jane.clone()));
        add_flight(&db, 2, Some(jane.clone()));
        assert!(matches!(
            db.assign_pilot(&[1, 99], Some(&bob.id)),
            Err(DatabaseError::FlightNotFound(99))
        ));
        assert_eq!(pilot_of(&db, 1), Some(jane.clone()));

        db.assign_pilot(&[1], Some(&bob.id)).unwrap();
        db.assign_pilot(&[2], None).unwrap();
        for (flight, expected) in [(1, Some(bob.details)), (2, None)] {
            db.delete_flight(flight).unwrap();
            add_flight(&db, flight, Some(jane.clone()));
            db.apply_saved_customizations(flight, &format!("hash-{flight}"))
                .unwrap();
            assert_eq!(pilot_of(&db, flight), expected);
        }
    }

    #[test]
    fn pilots_stay_after_their_flights_are_deleted() {
        let (dir, db) = open();
        let jane = details("County", "Jane", "1");
        add_flight(&db, 1, Some(jane.clone()));
        add_flight(&db, 2, Some(details("City", "Bob", "2")));
        db.create_pilot(&details("City", "Never Flew", "3"))
            .unwrap();
        let before: Vec<_> = db.list_pilots().unwrap();
        let ids = |list: &[PilotListEntry]| -> Vec<String> {
            list.iter().map(|p| p.pilot.id.clone()).collect()
        };

        db.delete_flight(1).unwrap();
        assert_eq!(ids(&db.list_pilots().unwrap()), ids(&before));
        db.delete_all_flights().unwrap();
        db.deduplicate_flights().unwrap();
        drop(db);
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        let after = db.list_pilots().unwrap();
        assert_eq!(ids(&after), ids(&before));
        assert!(after.iter().all(|p| p.flight_count == 0));

        // A new log of the same person uses the record that stayed.
        add_flight(&db, 3, Some(jane));
        assert_eq!(ids(&db.list_pilots().unwrap()), ids(&before));
        // Only a user deletes a pilot.
        let bob = after.iter().find(|p| p.pilot.details.name == "Bob");
        db.delete_pilot(&bob.unwrap().pilot.id).unwrap();
        assert_eq!(db.list_pilots().unwrap().len(), 2);
    }

    #[test]
    fn chat_is_off_in_new_databases_only() {
        let (dir, db) = open();
        let chat = |db: &Database| db.get_setting("chat_enabled").unwrap();
        assert_eq!(chat(&db).as_deref(), Some("false"));
        db.set_setting("chat_enabled", "true").unwrap();
        drop(db);
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        assert_eq!(chat(&db).as_deref(), Some("true"));
        // An older database without a saved value is left alone.
        let sql = "DELETE FROM settings WHERE key = 'chat_enabled'";
        db.conn.lock().unwrap().execute_batch(sql).unwrap();
        drop(db);
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        assert_eq!(chat(&db), None);
    }

    #[test]
    fn restoring_a_backup_does_not_duplicate_pilots() {
        let (dir, source) = open();
        add_flight(&source, 1, Some(details("County", "Jane", "1")));
        add_flight(&source, 2, Some(details("City", "Bob", "2")));
        let backup = dir.path().join("test.backup");
        source.export_backup(&backup).unwrap();

        let (_target_dir, target) = open();
        let current = details("County", "Jane Doe", "1");
        target.create_pilot(&current).unwrap();
        for _ in 0..2 {
            target.import_backup(&backup).unwrap();
            assert_eq!(target.list_pilots().unwrap().len(), 2);
            assert_eq!(pilot_of(&target, 1), Some(current.clone()));
            assert_eq!(pilot_of(&target, 2), Some(details("City", "Bob", "2")));
        }
    }

    #[test]
    fn upgrades_a_database_from_before_pilots() {
        let (dir, db) = open();
        add_flight(&db, 1, None);
        db.conn
            .lock()
            .unwrap()
            .execute_batch(
                "DROP VIEW flight_battery_samples;
                 DROP VIEW flight_battery_usage;
                 DROP INDEX idx_flights_start_time;
                 ALTER TABLE flights DROP COLUMN pilot_ref;
                 ALTER TABLE flight_customizations DROP COLUMN pilot_ref;
                 DROP TABLE pilots;",
            )
            .unwrap();
        drop(db);
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        assert_eq!(pilot_of(&db, 1), None);
        let jane = db.create_pilot(&details("County", "Jane", "1")).unwrap();
        db.assign_pilot(&[1], Some(&jane.id)).unwrap();
        assert_eq!(pilot_of(&db, 1), Some(jane.details));
    }
}
