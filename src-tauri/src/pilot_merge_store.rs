//! Make one pilot out of two records of the same person.

use super::equipment_store::in_transaction;
use super::{crew_store, former_pilot_store, pilot_store, Database, DatabaseError};
use crate::pilots::{Pilot, PilotEdit};
use duckdb::{params, Connection};

/// Put everything linked to pilot `from` under the record of pilot `to`.
pub(super) fn relink(conn: &Connection, from: &str, to: &str) -> Result<(), DatabaseError> {
    crew_store::replace_pilot(conn, from, to)?;
    for table in [
        "flights",
        "flight_customizations",
        former_pilot_store::TABLE,
    ] {
        conn.execute(
            &format!("UPDATE {table} SET pilot_ref = ? WHERE pilot_ref = ?"),
            params![to, from],
        )?;
    }
    // Saved reports and filters can be limited to some pilots.
    conn.execute(
        "UPDATE settings SET value = replace(value, ?, ?)
         WHERE key IN ('custom_reports', 'flight_list_filter_profiles_v1') AND contains(value, ?)",
        params![from, to, from],
    )?;
    Ok(())
}

impl Database {
    /// Give the flights, crew entries and earlier details of `remove` to
    /// `keep`, who gets the details of `edit`, and delete `remove`. Uploads
    /// with the details either had before go to the merged pilot.
    pub fn merge_pilots(
        &self,
        keep: &str,
        remove: &str,
        edit: &PilotEdit,
    ) -> Result<Pilot, DatabaseError> {
        let _workload = self.workload.write();
        let conn = self.conn.lock().unwrap();
        if keep == remove {
            return Err(DatabaseError::InvalidPilot("choose two different pilots"));
        }
        let kept = pilot_store::require(&conn, keep)?;
        let removed = pilot_store::require(&conn, remove)?;
        let details = pilot_store::checked(&conn, &edit.details, &[keep, remove])?;
        // One of the records would lose its license details without a word.
        let credentials = pilot_store::checked_credentials(edit)?.ok_or(
            DatabaseError::InvalidPilot("the license details are missing"),
        )?;
        let together = crew_store::flights_together(&conn, keep, remove)?;
        if together > 0 {
            return Err(DatabaseError::PilotsFlewTogether(together));
        }
        in_transaction(&conn, || {
            former_pilot_store::remember(&conn, &kept, &details)?;
            former_pilot_store::remember(&conn, &removed, &details)?;
            relink(&conn, remove, keep)?;
            conn.execute("DELETE FROM pilots WHERE id = ?", params![remove])?;
            pilot_store::save_details(&conn, keep, &details)?;
            pilot_store::save_credentials(&conn, keep, &credentials)
        })?;
        Ok(Pilot {
            id: keep.to_owned(),
            details,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::crew::CrewEntry;
    use crate::models::FlightMetadata;
    use crate::pilots::{PilotCredentials, PilotDetails};
    use serde_json::{json, Value};

    fn open() -> (tempfile::TempDir, Database) {
        let dir = tempfile::tempdir().unwrap();
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        (dir, db)
    }

    fn edit(name: &str, id: &str, license: &str) -> PilotEdit {
        PilotEdit {
            details: PilotDetails {
                name: name.into(),
                pilot_id: id.into(),
                agency: "County".into(),
            },
            credentials: Some(PilotCredentials {
                license_number: license.into(),
                ..Default::default()
            }),
        }
    }

    /// Add a flight whose log names this pilot. Returns the pilot's record ID.
    fn upload(db: &Database, id: i64, name: &str, pilot_id: &str) -> String {
        let flight: FlightMetadata = serde_json::from_value(json!({
            "id": id, "file_name": format!("{id}.csv"), "display_name": format!("{id}"),
            "file_hash": format!("hash-{id}"), "duration_secs": 60.0,
            "point_count": 0, "photo_count": 0, "video_count": 0,
            "pilot": edit(name, pilot_id, "").details,
        }))
        .unwrap();
        db.insert_flight(&flight).unwrap();
        flown_by(db, id)
    }

    fn flown_by(db: &Database, flight: i64) -> String {
        db.get_flight_by_id(flight).unwrap().pilot.unwrap().id
    }

    fn set_crew(db: &Database, flight: i64, crew: Value) {
        let crew: Vec<CrewEntry> = serde_json::from_value(crew).unwrap();
        db.set_crew(flight, &crew).unwrap();
    }

    #[test]
    fn everything_of_both_goes_to_the_merged_pilot() {
        let (dir, db) = open();
        let first = upload(&db, 1, "Jane", "12");
        let second = upload(&db, 2, "J. Doe", "21");
        let bob = upload(&db, 3, "Bob", "5");
        db.update_pilot(&second, &edit("Jan Doe", "21", ""))
            .unwrap();
        set_crew(&db, 3, json!([{"role": "instructor", "pilot": second}]));
        db.assign_pilot(&[2], Some(&second)).unwrap();
        for key in ["custom_reports", "flight_list_filter_profiles_v1"] {
            db.set_setting(key, &format!("[\"{second}\"]")).unwrap();
        }
        let backup = dir.path().join("before.backup");
        db.export_backup(&backup).unwrap();

        // Neither record had the name or ID that is right.
        let right = edit("Jane Doe", "22", "L-1");
        let merged = db.merge_pilots(&first, &second, &right).unwrap();
        assert_eq!(
            (merged.id.as_str(), &merged.details),
            (first.as_str(), &right.details)
        );
        let check = |db: &Database| {
            let list = db.list_pilots().unwrap();
            assert_eq!(list.len(), 2);
            let jane = list.iter().find(|p| p.pilot.id == first).unwrap();
            assert_eq!((jane.flight_count, jane.crew_count), (2, 1));
            assert_eq!(jane.pilot.details, right.details);
            assert_eq!(jane.credentials.license_number, "L-1");
        };
        check(&db);
        assert_eq!(flown_by(&db, 3), bob);
        for key in ["custom_reports", "flight_list_filter_profiles_v1"] {
            let saved = db.get_setting(key).unwrap().unwrap();
            assert_eq!(saved, format!("[\"{first}\"]"));
        }

        // A backup from before the merge does not bring the other one back.
        db.import_backup(&backup).unwrap();
        check(&db);

        // Uploads with any of the old details, and a log imported again.
        let old = [("Jane", "12"), ("J. Doe", "21"), ("Jan Doe", "21")];
        for (flight, (name, id)) in (10..).zip(old) {
            assert_eq!(upload(&db, flight, name, id), first);
        }
        db.delete_flight(2).unwrap();
        upload(&db, 2, "Bob", "5");
        db.apply_saved_customizations(2, "hash-2").unwrap();
        assert_eq!(flown_by(&db, 2), first);
        assert_eq!(db.list_pilots().unwrap().len(), 2);
    }

    #[test]
    fn refuses_what_would_lose_or_mix_up_records() {
        let (_dir, db) = open();
        let first = upload(&db, 1, "Jane", "12");
        let second = upload(&db, 2, "Jane", "21");
        let third = upload(&db, 3, "Ann", "3");
        let good = edit("Jane", "21", "");
        let mut bare = good.clone();
        bare.credentials = None;
        for (remove, edit) in [(&first, &good), (&second, &bare)] {
            let result = db.merge_pilots(&first, remove, edit);
            assert!(matches!(result, Err(DatabaseError::InvalidPilot(_))));
        }
        let taken = db.merge_pilots(&first, &second, &edit("X", "3", ""));
        assert!(matches!(taken, Err(DatabaseError::PilotExists)));
        let missing = db.merge_pilots(&first, "missing", &good);
        assert!(matches!(missing, Err(DatabaseError::PilotNotFound)));

        // On one flight as pilot and crew, or both in the crew: two people.
        for (flight, crew) in [
            (1, json!([{"role": "other", "pilot": second}])),
            (
                3,
                json!([{"role": "other", "pilot": first}, {"role": "instructor", "pilot": second}]),
            ),
        ] {
            set_crew(&db, flight, crew);
            let result = db.merge_pilots(&first, &second, &good);
            assert!(matches!(result, Err(DatabaseError::PilotsFlewTogether(1))));
            set_crew(&db, flight, json!([]));
        }
        assert_eq!(db.list_pilots().unwrap().len(), 3);
        assert_eq!(flown_by(&db, 2), second);
        db.merge_pilots(&second, &first, &good).unwrap();
        assert_eq!(flown_by(&db, 1), second);
        assert_eq!(flown_by(&db, 3), third);
    }

    #[test]
    fn a_backup_with_corrected_pilots_keeps_people_apart() {
        let (dir, source) = open();
        let jane = upload(&source, 1, "Jane", "12");
        source.update_pilot(&jane, &edit("Jane", "21", "")).unwrap();
        // Somebody else with the details that Jane had.
        let other = source.create_pilot(&edit("Jane", "12", "")).unwrap().id;
        source.assign_pilot(&[1], Some(&other)).unwrap();
        let backup = dir.path().join("test.backup");
        source.export_backup(&backup).unwrap();
        let (_target_dir, target) = open();
        target.import_backup(&backup).unwrap();
        assert_eq!(target.list_pilots().unwrap().len(), 2);
        assert_eq!(flown_by(&target, 1), other);
    }
}
