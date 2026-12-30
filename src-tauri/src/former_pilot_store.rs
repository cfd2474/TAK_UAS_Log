//! Details that listed pilots had before someone corrected them. A flight app
//! that still sends the old ones is matched to the corrected pilot.

use super::DatabaseError;
use crate::pilots::{Pilot, PilotDetails};
use duckdb::{params, Connection};
use std::collections::HashMap;
use std::path::Path;

pub(super) const TABLE: &str = "former_pilot_details";

pub(super) const CREATE_TABLE: &str = "CREATE TABLE IF NOT EXISTS former_pilot_details (
    pilot_ref VARCHAR NOT NULL,
    name      VARCHAR NOT NULL,
    pilot_id  VARCHAR NOT NULL,
    agency    VARCHAR NOT NULL
);";

fn read(conn: &Connection, source: &str) -> Result<Vec<Pilot>, DatabaseError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT pilot_ref, name, pilot_id, agency FROM {source}"
    ))?;
    let former = stmt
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
    Ok(former)
}

fn insert(conn: &Connection, former: &Pilot) -> Result<(), DatabaseError> {
    let d = &former.details;
    conn.execute(
        "INSERT INTO former_pilot_details (pilot_ref, name, pilot_id, agency) VALUES (?, ?, ?, ?)",
        params![former.id, d.name, d.pilot_id, d.agency],
    )?;
    Ok(())
}

/// Call before `current` gets the details `new`. The last pilot who had the
/// same details keeps them.
pub(super) fn remember(
    conn: &Connection,
    current: &Pilot,
    new: &PilotDetails,
) -> Result<(), DatabaseError> {
    if current.details.reads_like(new) {
        return Ok(());
    }
    for former in read(conn, TABLE)? {
        let d = &former.details;
        if d.reads_like(&current.details) {
            conn.execute(
                "DELETE FROM former_pilot_details WHERE name = ? AND pilot_id = ? AND agency = ?",
                params![d.name, d.pilot_id, d.agency],
            )?;
        }
    }
    insert(conn, current)
}

/// Record ID of the pilot who had exactly these details.
pub(super) fn find(
    conn: &Connection,
    details: &PilotDetails,
) -> Result<Option<String>, DatabaseError> {
    let former = read(conn, TABLE)?.into_iter();
    Ok(former
        .filter(|f| f.details.reads_like(details))
        .map(|f| f.id)
        .next())
}

pub(super) fn forget(conn: &Connection, pilot: &str) -> Result<(), DatabaseError> {
    conn.execute(
        "DELETE FROM former_pilot_details WHERE pilot_ref = ?",
        params![pilot],
    )?;
    Ok(())
}

/// Add those of a backup; what is recorded here wins. `replaced` has the record
/// IDs of the backup that have another one here.
pub(super) fn restore(
    conn: &Connection,
    parquet: &Path,
    replaced: &HashMap<String, String>,
) -> Result<(), DatabaseError> {
    let path = parquet.to_string_lossy().replace('\'', "''");
    let known = read(conn, TABLE)?;
    for mut former in read(conn, &format!("read_parquet('{path}')"))? {
        if !known.iter().any(|k| k.details.reads_like(&former.details)) {
            if let Some(id) = replaced.get(&former.id) {
                former.id.clone_from(id);
            }
            insert(conn, &former)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::super::Database;
    use super::*;
    use crate::models::FlightMetadata;
    use crate::pilots::PilotEdit;
    use serde_json::json;

    fn open() -> (tempfile::TempDir, Database) {
        let dir = tempfile::tempdir().unwrap();
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        (dir, db)
    }

    fn edit(agency: &str, name: &str, id: &str) -> PilotEdit {
        PilotEdit {
            details: PilotDetails {
                name: name.into(),
                pilot_id: id.into(),
                agency: agency.into(),
            },
            credentials: None,
        }
    }

    /// Record ID of the pilot a new log with these details is given to.
    fn upload(db: &Database, id: i64, (agency, name, pilot_id): (&str, &str, &str)) -> String {
        let flight: FlightMetadata = serde_json::from_value(json!({
            "id": id, "file_name": format!("{id}.csv"), "display_name": format!("{id}"),
            "file_hash": format!("hash-{id}"), "duration_secs": 60.0,
            "point_count": 0, "photo_count": 0, "video_count": 0,
            "pilot": edit(agency, name, pilot_id).details,
        }))
        .unwrap();
        db.insert_flight(&flight).unwrap();
        db.get_flight_by_id(id).unwrap().pilot.unwrap().id
    }

    fn count(db: &Database) -> usize {
        db.list_pilots().unwrap().len()
    }

    #[test]
    fn old_details_lead_to_the_corrected_pilot() {
        let (dir, db) = open();
        let jane = upload(&db, 1, ("County", "Jane", "12"));
        for corrected in [
            edit("County", "Jane Doe", "12"),
            edit("County", "Jane Doe", "21"),
            edit("City", "Jane Doe", "21"),
        ] {
            db.update_pilot(&jane, &corrected).unwrap();
        }
        let bob = upload(&db, 2, ("County", "Bob", ""));
        db.update_pilot(&bob, &edit("County", "Robert", ""))
            .unwrap();
        drop(db);
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        let old = [
            ("county", "JANE", "12"),
            ("County", "Jane Doe", "12"),
            ("County", "Jane Doe", "21"),
        ];
        for (flight, details) in (10..).zip(old) {
            assert_eq!(upload(&db, flight, details), jane);
        }
        assert_eq!(upload(&db, 20, ("County", "Bob", "")), bob);
        assert_eq!(count(&db), 2);
        let shown = db.get_flight_by_id(10).unwrap().pilot.unwrap().details;
        assert_eq!(shown, edit("City", "Jane Doe", "21").details);
    }

    #[test]
    fn an_old_id_belongs_to_whoever_has_it_now() {
        let (_dir, db) = open();
        let jane = upload(&db, 1, ("County", "Jane", "12"));
        db.update_pilot(&jane, &edit("County", "Jane", "21"))
            .unwrap();
        // The ID alone is not enough: this is the person it belongs to.
        let bob = upload(&db, 2, ("County", "Bob", "12"));
        assert_ne!(bob, jane);
        assert_eq!(upload(&db, 3, ("County", "Robert", "12")), bob);
        assert_eq!(upload(&db, 4, ("County", "", "12")), bob);
        // Jane's controller still sends Bob's ID with her name.
        assert_eq!(upload(&db, 5, ("County", "Jane", "12")), jane);
        // A listed pilot with exactly these details comes first.
        db.update_pilot(&bob, &edit("County", "Bob", "13")).unwrap();
        let other = db.create_pilot(&edit("County", "Jane", "12")).unwrap().id;
        assert_eq!(upload(&db, 6, ("County", "Jane", "12")), other);
        assert_eq!(count(&db), 3);
    }

    #[test]
    fn a_log_without_a_name_can_use_an_old_id_nobody_has() {
        let (_dir, db) = open();
        let jane = upload(&db, 1, ("County", "", "12"));
        // The log that adds the name, then a correction of the ID.
        assert_eq!(upload(&db, 2, ("County", "Jane", "12")), jane);
        db.update_pilot(&jane, &edit("County", "Jane", "21"))
            .unwrap();
        assert_eq!(upload(&db, 3, ("County", "", "12")), jane);
        assert_eq!(count(&db), 1);
    }

    #[test]
    fn the_last_pilot_with_the_details_keeps_them() {
        let (_dir, db) = open();
        let old = ("County", "Jane", "12");
        let first = upload(&db, 1, old);
        db.update_pilot(&first, &edit("County", "Jane", "21"))
            .unwrap();
        let second = db.create_pilot(&edit("County", "Jane", "12")).unwrap().id;
        db.update_pilot(&second, &edit("County", "Jane", "22"))
            .unwrap();
        assert_eq!(upload(&db, 2, old), second);
        db.assign_pilot(&[2], None).unwrap();
        db.delete_pilot(&second).unwrap();
        assert!(![first, second].contains(&upload(&db, 3, old)));
    }

    #[test]
    fn imported_names_and_refused_edits() {
        let (_dir, db) = open();
        let jane = upload(&db, 1, ("County", "Jane", "12"));
        db.import_pilots(&[edit("County", "Jane Doe", "12")], false)
            .unwrap();
        db.create_pilot(&edit("County", "Bob", "1")).unwrap();
        assert!(db
            .update_pilot(&jane, &edit("County", "Jane", "1"))
            .is_err());
        let former = read(&db.conn.lock().unwrap(), TABLE).unwrap();
        assert_eq!(former.len(), 1);
        db.update_pilot(&jane, &edit("County", "Jane Doe", "21"))
            .unwrap();
        assert_eq!(upload(&db, 2, ("County", "Jane", "12")), jane);
    }

    #[test]
    fn backups_keep_old_details() {
        let (dir, source) = open();
        let jane = upload(&source, 1, ("County", "Jane", "12"));
        source
            .update_pilot(&jane, &edit("County", "Jane", "21"))
            .unwrap();
        let backup = dir.path().join("test.backup");
        source.export_backup(&backup).unwrap();

        // Listed there under another record ID.
        let (_other_dir, other) = open();
        let there = other
            .create_pilot(&edit("County", "Jane", "21"))
            .unwrap()
            .id;
        for _ in 0..2 {
            other.import_backup(&backup).unwrap();
            let former = read(&other.conn.lock().unwrap(), TABLE).unwrap();
            assert_eq!(former.len(), 1);
        }
        assert_eq!(upload(&other, 2, ("County", "Jane", "12")), there);
        assert_eq!(count(&other), 1);
    }
}
