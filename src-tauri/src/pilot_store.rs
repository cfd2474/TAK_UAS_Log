//! Pilot records of one profile, and the pilot linked to each flight.
//!
//! A record stays until a user deletes it: deleting flights never removes one.

use super::equipment_store::in_transaction;
use super::{crew_store, former_pilot_store, pilot_merge_store, Database, DatabaseError};
use crate::import_row::ImportRow;
use crate::pilots::{Pilot, PilotCredentials, PilotDetails, PilotEdit, PilotListEntry, PilotType};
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
ALTER TABLE pilots ADD COLUMN IF NOT EXISTS pilot_type VARCHAR DEFAULT '';
ALTER TABLE pilots ADD COLUMN IF NOT EXISTS license_number VARCHAR DEFAULT '';
ALTER TABLE pilots ADD COLUMN IF NOT EXISTS notes VARCHAR DEFAULT '';
ALTER TABLE pilots ADD COLUMN IF NOT EXISTS license_issued DATE;
ALTER TABLE pilots ADD COLUMN IF NOT EXISTS license_expires DATE;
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

/// Credentials by record ID. Older backups lack some or all of the columns.
fn read_credentials(
    conn: &Connection,
    source: &str,
) -> Result<HashMap<String, PilotCredentials>, DatabaseError> {
    let present = conn
        .prepare(&format!("DESCRIBE SELECT * FROM {source}"))?
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?;
    let columns = [
        "pilot_type",
        "license_number",
        "notes",
        "license_issued",
        "license_expires",
    ]
    .map(|name| match present.iter().any(|column| column == name) {
        true => format!("COALESCE({name}::VARCHAR, '')"),
        false => "''".to_owned(),
    })
    .join(", ");
    let mut stmt = conn.prepare(&format!("SELECT id, {columns} FROM {source}"))?;
    let credentials = stmt
        .query_map([], |row| {
            Ok((
                row.get(0)?,
                PilotCredentials {
                    kind: PilotType::from_name(&row.get::<_, String>(1)?),
                    license_number: row.get(2)?,
                    notes: row.get(3)?,
                    issued_on: row.get::<_, String>(4)?.parse().ok(),
                    expires_on: row.get::<_, String>(5)?.parse().ok(),
                },
            ))
        })?
        .collect::<Result<_, _>>()?;
    Ok(credentials)
}

pub(super) fn save_details(
    conn: &Connection,
    id: &str,
    details: &PilotDetails,
) -> Result<(), DatabaseError> {
    conn.execute(
        "UPDATE pilots SET name = ?, pilot_id = ?, agency = ? WHERE id = ?",
        params![details.name, details.pilot_id, details.agency, id],
    )?;
    Ok(())
}

pub(super) fn save_credentials(
    conn: &Connection,
    id: &str,
    credentials: &PilotCredentials,
) -> Result<(), DatabaseError> {
    conn.execute(
        "UPDATE pilots SET pilot_type = ?, license_number = ?, notes = ?,
             license_issued = ?::DATE, license_expires = ?::DATE WHERE id = ?",
        params![
            credentials.kind.map_or("", PilotType::as_str),
            credentials.license_number,
            credentials.notes,
            credentials.issued_on.map(|day| day.to_string()),
            credentials.expires_on.map(|day| day.to_string()),
            id
        ],
    )?;
    Ok(())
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

/// The listed pilot a log means. Someone's old ID may be another pilot's now,
/// so old details count before the ID only when they include the name.
fn find(conn: &Connection, details: &PilotDetails) -> Result<Option<Pilot>, DatabaseError> {
    let known = all(conn)?;
    let listed = |matches: &dyn Fn(&Pilot) -> bool| known.iter().find(|p| matches(p)).cloned();
    if let Some(pilot) = listed(&|p| p.details.reads_like(details)) {
        return Ok(Some(pilot));
    }
    let former = former_pilot_store::find(conn, details)?;
    let former = former.and_then(|id| listed(&|p| p.id == id));
    let current = listed(&|p| p.details.same_pilot(details));
    Ok(if details.name.is_empty() {
        current.or(former)
    } else {
        former.or(current)
    })
}

/// The record for the pilot named in a log, added to the list if new. Existing
/// records win over the log, so corrections made here are not undone.
pub(super) fn find_or_create(
    conn: &Connection,
    details: &PilotDetails,
) -> Result<String, DatabaseError> {
    let Some(pilot) = find(conn, details)? else {
        let pilot = new_pilot(details.clone());
        insert(conn, &pilot)?;
        return Ok(pilot.id);
    };
    if pilot.details.name.is_empty() && !details.name.is_empty() {
        let named = PilotDetails {
            name: details.name.clone(),
            ..pilot.details.clone()
        };
        former_pilot_store::remember(conn, &pilot, &named)?;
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
/// Someone already listed under another record ID keeps the current record, and
/// credentials it lacks are filled in from the backup. Returns the record IDs
/// of the backup that have another one here.
pub(super) fn restore(
    conn: &Connection,
    parquet: &Path,
) -> Result<HashMap<String, String>, DatabaseError> {
    let path = parquet.to_string_lossy().replace('\'', "''");
    let source = format!("read_parquet('{path}')");
    let mut replaced = HashMap::new();
    let mut saved = read_credentials(conn, &source)?;
    let current_credentials = read_credentials(conn, "pilots")?;
    for pilot in read_pilots(conn, &source)? {
        let listed = all(conn)?.into_iter().find(|p| p.id == pilot.id);
        let current = match listed {
            Some(listed) => Some(listed),
            None => find(conn, &pilot.details)?,
        };
        if current.is_none() {
            insert(conn, &pilot)?;
        }
        let current = current.as_ref().unwrap_or(&pilot);
        if let Some(mut from_backup) = saved.remove(&pilot.id) {
            let own = current_credentials.get(&current.id).cloned();
            let own = own.unwrap_or_default();
            // Dates of an earlier license do not belong to the current one.
            if own.issued_on.or(own.expires_on).is_some() {
                (from_backup.issued_on, from_backup.expires_on) = (None, None);
            }
            let merged = own.or(from_backup);
            save_credentials(conn, &current.id, &merged)?;
        }
        if current.id == pilot.id {
            continue;
        }
        pilot_merge_store::relink(conn, &pilot.id, &current.id)?;
        replaced.insert(pilot.id.clone(), current.id.clone());
    }
    Ok(replaced)
}

pub(super) fn require(conn: &Connection, id: &str) -> Result<Pilot, DatabaseError> {
    let pilot = all(conn)?.into_iter().find(|p| p.id == id);
    pilot.ok_or(DatabaseError::PilotNotFound)
}

/// Clean details that no pilot other than those of `except` already has.
pub(super) fn checked(
    conn: &Connection,
    details: &PilotDetails,
    except: &[&str],
) -> Result<PilotDetails, DatabaseError> {
    let details = details.validated().map_err(DatabaseError::InvalidPilot)?;
    let taken = all(conn)?
        .iter()
        .any(|p| !except.contains(&p.id.as_str()) && p.details.same_pilot(&details));
    if taken {
        return Err(DatabaseError::PilotExists);
    }
    Ok(details)
}

pub(super) fn checked_credentials(
    edit: &PilotEdit,
) -> Result<Option<PilotCredentials>, DatabaseError> {
    let credentials = edit.credentials.as_ref().map(PilotCredentials::validated);
    credentials.transpose().map_err(DatabaseError::InvalidPilot)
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
        let crew_counts = crew_store::flights_by_pilot(&conn)?;
        let mut credentials = read_credentials(&conn, "pilots")?;
        let pilots = all(&conn)?.into_iter();
        Ok(pilots
            .map(|pilot| PilotListEntry {
                flight_count: counts.get(&pilot.id).copied().unwrap_or(0),
                crew_count: crew_counts.get(&pilot.id).copied().unwrap_or(0),
                credentials: credentials.remove(&pilot.id).unwrap_or_default(),
                pilot,
            })
            .collect())
    }

    /// Who the pilots are, without anything recorded about them.
    pub fn pilot_details(&self) -> Result<Vec<PilotDetails>, DatabaseError> {
        let conn = self.conn.lock().unwrap();
        Ok(all(&conn)?.into_iter().map(|pilot| pilot.details).collect())
    }

    pub fn create_pilot(&self, edit: &PilotEdit) -> Result<Pilot, DatabaseError> {
        let conn = self.conn.lock().unwrap();
        let credentials = checked_credentials(edit)?;
        let pilot = new_pilot(checked(&conn, &edit.details, &[])?);
        insert(&conn, &pilot)?;
        if let Some(credentials) = credentials {
            save_credentials(&conn, &pilot.id, &credentials)?;
        }
        Ok(pilot)
    }

    /// Correct a pilot. All their flights show the change.
    pub fn update_pilot(&self, id: &str, edit: &PilotEdit) -> Result<Pilot, DatabaseError> {
        let conn = self.conn.lock().unwrap();
        let current = require(&conn, id)?;
        let credentials = checked_credentials(edit)?;
        let details = checked(&conn, &edit.details, &[id])?;
        in_transaction(&conn, || {
            former_pilot_store::remember(&conn, &current, &details)?;
            save_details(&conn, id, &details)?;
            match &credentials {
                Some(credentials) => save_credentials(&conn, id, credentials),
                None => Ok(()),
            }
        })?;
        Ok(Pilot {
            id: id.to_owned(),
            details,
        })
    }

    /// Add the pilots of a list and complete those already listed: filled
    /// fields win, blank ones keep what is recorded. Saves nothing when a row
    /// has a problem or `dry_run` is set. Returns one result per row.
    pub fn import_pilots(
        &self,
        rows: &[PilotEdit],
        dry_run: bool,
    ) -> Result<Vec<ImportRow>, DatabaseError> {
        let conn = self.conn.lock().unwrap();
        let known = all(&conn)?;
        let credentials = read_credentials(&conn, "pilots")?;
        let mut seen: Vec<PilotDetails> = Vec::with_capacity(rows.len());
        let mut changes: Vec<(bool, Pilot, PilotCredentials)> = Vec::new();
        let mut results = Vec::with_capacity(rows.len());
        for row in rows {
            let wanted = row.credentials.clone().unwrap_or_default().validated();
            let (details, wanted) = match (row.details.validated(), wanted) {
                (Ok(details), Ok(wanted)) => (details, wanted),
                (Err(reason), _) | (_, Err(reason)) => {
                    results.push(ImportRow::Invalid(reason));
                    seen.push(PilotDetails::default());
                    continue;
                }
            };
            let earlier = seen.iter().position(|d| d.same_pilot(&details));
            let current = known.iter().find(|p| p.details.same_pilot(&details));
            seen.push(details.clone());
            if let Some(index) = earlier {
                results.push(ImportRow::Repeats(index));
                continue;
            }
            let Some(current) = current else {
                results.push(ImportRow::Added);
                changes.push((true, new_pilot(details), wanted));
                continue;
            };
            let recorded = credentials.get(&current.id).cloned().unwrap_or_default();
            let mut pilot = current.clone();
            // The ID and agency already match; only the name can be new.
            if !details.name.is_empty() {
                pilot.details.name = details.name;
            }
            let merged = wanted.or(recorded.clone());
            // A new date may not fit the one already recorded.
            if let Err(reason) = merged.validated() {
                results.push(ImportRow::Invalid(reason));
                continue;
            }
            if pilot == *current && merged == recorded {
                results.push(ImportRow::Unchanged);
            } else {
                results.push(ImportRow::Updated);
                changes.push((false, pilot, merged));
            }
        }
        if dry_run || results.iter().any(ImportRow::is_problem) {
            return Ok(results);
        }
        in_transaction(&conn, || {
            for (is_new, pilot, credentials) in &changes {
                if *is_new {
                    insert(&conn, pilot)?;
                } else {
                    let current = require(&conn, &pilot.id)?;
                    former_pilot_store::remember(&conn, &current, &pilot.details)?;
                    conn.execute(
                        "UPDATE pilots SET name = ? WHERE id = ?",
                        params![pilot.details.name, pilot.id],
                    )?;
                }
                save_credentials(&conn, &pilot.id, credentials)?;
            }
            Ok(())
        })?;
        Ok(results)
    }

    /// Remove a pilot who neither flew nor was in a crew.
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
        if let Some(&flights) = crew_store::flights_by_pilot(&conn)?.get(id) {
            return Err(DatabaseError::PilotInCrew(flights));
        }
        in_transaction(&conn, || {
            former_pilot_store::forget(&conn, id)?;
            conn.execute("DELETE FROM pilots WHERE id = ?", params![id])?;
            Ok(())
        })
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

    fn edit(agency: &str, name: &str, id: &str) -> PilotEdit {
        PilotEdit {
            details: details(agency, name, id),
            credentials: None,
        }
    }

    fn with(edit: PilotEdit, kind: Option<PilotType>, license: &str, notes: &str) -> PilotEdit {
        let credentials = Some(PilotCredentials {
            kind,
            license_number: license.into(),
            notes: notes.into(),
            ..Default::default()
        });
        PilotEdit {
            credentials,
            ..edit
        }
    }

    fn credentials_of(db: &Database, name: &str) -> PilotCredentials {
        let list = db.list_pilots().unwrap();
        let entry = list.into_iter().find(|p| p.pilot.details.name == name);
        entry.unwrap().credentials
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
        db.update_pilot(&list[0].pilot.id, &edit("County", "Jane Doe", "107-1"))
            .unwrap();
        add_flight(&db, 4, Some(details("County", "Jane Do", "107-1")));
        for flight in [1, 2, 4] {
            assert_eq!(pilot_of(&db, flight), Some(fixed.clone()));
        }
    }

    #[test]
    fn credentials_stay_in_the_pilot_list() {
        let (dir, db) = open();
        let jane = with(
            edit("County", "Jane", "1"),
            Some(PilotType::CoaCow),
            "L-1",
            "Night",
        );
        let id = db.create_pilot(&jane).unwrap().id;
        assert_eq!(Some(credentials_of(&db, "Jane")), jane.credentials);

        // Leaving them out keeps them, also through imports and a restart.
        db.update_pilot(&id, &edit("County", "Jane Doe", "1"))
            .unwrap();
        add_flight(&db, 1, Some(details("County", "J", "1")));
        drop(db);
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        assert_eq!(Some(credentials_of(&db, "Jane Doe")), jane.credentials);
        let flight = json!(db.get_flight_by_id(1).unwrap()).to_string();
        assert!(flight.contains("Jane Doe") && !flight.contains("L-1"));

        // Refused as a whole, and blanks clear them.
        let long = with(edit("County", "Changed", "1"), None, &"x".repeat(201), "");
        assert!(matches!(
            db.update_pilot(&id, &long),
            Err(DatabaseError::InvalidPilot(_))
        ));
        assert_eq!(Some(credentials_of(&db, "Jane Doe")), jane.credentials);
        db.update_pilot(&id, &with(edit("County", "Jane Doe", "1"), None, "", ""))
            .unwrap();
        assert_eq!(credentials_of(&db, "Jane Doe"), PilotCredentials::default());
    }

    #[test]
    fn imports_a_list_completely_or_not_at_all() {
        use ImportRow::*;
        let (_dir, db) = open();
        let jane = with(
            edit("County", "Jane", "1"),
            Some(PilotType::Other),
            "",
            "Keep",
        );
        db.create_pilot(&jane).unwrap();
        db.create_pilot(&edit("City", "Bob", "")).unwrap();
        let good = [
            with(
                edit("COUNTY", "", "1"),
                Some(PilotType::Part107),
                " L-1 ",
                "",
            ),
            edit("city", "Bob", ""),
            with(edit("City", "New", "9"), None, "L-9", "a"),
        ];
        let expected = vec![Updated, Unchanged, Added];

        let mut bad = good.to_vec();
        bad.extend([edit("City", "", ""), edit("CITY", "Twice", "9")]);
        let results = db.import_pilots(&bad, false).unwrap();
        let problem = "enter a name or a pilot ID";
        assert_eq!(results[..3], expected[..]);
        assert_eq!(results[3..], [Invalid(problem), Repeats(2)]);
        assert_eq!(db.import_pilots(&good, true).unwrap(), expected);
        assert_eq!(db.list_pilots().unwrap().len(), 2);
        assert_eq!(Some(credentials_of(&db, "Jane")), jane.credentials);

        assert_eq!(db.import_pilots(&good, false).unwrap(), expected);
        assert_eq!(db.list_pilots().unwrap().len(), 3);
        let merged = with(jane, Some(PilotType::Part107), "L-1", "Keep");
        assert_eq!(Some(credentials_of(&db, "Jane")), merged.credentials);
        assert_eq!(credentials_of(&db, "New").license_number, "L-9");
        let again = db.import_pilots(&good, false).unwrap();
        assert_eq!(again, vec![Unchanged, Unchanged, Unchanged]);
    }

    #[test]
    fn restoring_a_backup_fills_in_missing_credentials() {
        let (dir, source) = open();
        for (name, id) in [("Jane", "1"), ("Bob", "2")] {
            let pilot = with(
                edit("City", name, id),
                Some(PilotType::Part107),
                id,
                "saved",
            );
            source.create_pilot(&pilot).unwrap();
        }
        let backup = dir.path().join("test.backup");
        source.export_backup(&backup).unwrap();

        let (_target_dir, target) = open();
        let jane = with(edit("City", "Jane", "1"), None, "newer", "");
        target.create_pilot(&jane).unwrap();
        for _ in 0..2 {
            target.import_backup(&backup).unwrap();
            let merged = with(jane.clone(), Some(PilotType::Part107), "newer", "saved");
            assert_eq!(Some(credentials_of(&target, "Jane")), merged.credentials);
            assert_eq!(credentials_of(&target, "Bob").license_number, "2");
        }
    }

    fn dated(edit: PilotEdit, issued: &str, expires: &str) -> PilotEdit {
        let credentials = Some(PilotCredentials {
            issued_on: issued.parse().ok(),
            expires_on: expires.parse().ok(),
            ..edit.credentials.clone().unwrap_or_default()
        });
        PilotEdit {
            credentials,
            ..edit
        }
    }

    #[test]
    fn license_dates_are_kept_and_restored() {
        let (dir, db) = open();
        let jane = dated(edit("City", "Jane", "1"), "2024-02-29", "2026-02-28");
        let id = db.create_pilot(&jane).unwrap().id;
        assert_eq!(Some(credentials_of(&db, "Jane")), jane.credentials);
        assert!(matches!(
            db.update_pilot(&id, &dated(jane.clone(), "2026-03-01", "2026-02-28")),
            Err(DatabaseError::InvalidPilot(_))
        ));
        let backup = dir.path().join("test.backup");
        db.export_backup(&backup).unwrap();

        // Renewed since, without a known expiry: the old one must not return.
        let renewed = dated(jane.clone(), "2026-01-15", "");
        db.update_pilot(&id, &renewed).unwrap();
        db.import_backup(&backup).unwrap();
        assert_eq!(Some(credentials_of(&db, "Jane")), renewed.credentials);
        let (_other_dir, other) = open();
        other.create_pilot(&edit("City", "Jane", "1")).unwrap();
        other.import_backup(&backup).unwrap();
        assert_eq!(Some(credentials_of(&other, "Jane")), jane.credentials);
    }

    #[test]
    fn imported_dates_must_fit_the_recorded_ones() {
        let (_dir, db) = open();
        let jane = dated(edit("City", "Jane", "1"), "2025-01-01", "2027-01-01");
        db.create_pilot(&jane).unwrap();
        let too_early = dated(edit("City", "", "1"), "", "2024-06-01");
        let results = db.import_pilots(&[too_early], false).unwrap();
        assert!(matches!(results[..], [ImportRow::Invalid(_)]));
        let renewed = dated(edit("City", "", "1"), "", "2029-01-01");
        let results = db.import_pilots(&[renewed], false).unwrap();
        assert_eq!(results, [ImportRow::Updated]);
        let expected = dated(jane, "2025-01-01", "2029-01-01");
        assert_eq!(Some(credentials_of(&db, "Jane")), expected.credentials);
    }

    #[test]
    fn restores_pilots_from_before_credentials() {
        let (dir, db) = open();
        let jane = with(edit("City", "Jane", "1"), Some(PilotType::Other), "L", "");
        db.create_pilot(&jane).unwrap();
        let conn = db.conn.lock().unwrap();
        let parquet = dir.path().join("pilots.parquet");
        let path = parquet.to_string_lossy();
        conn.execute_batch(&format!(
            "COPY (SELECT 'old' AS id, 'Bob' AS name, '2' AS pilot_id, 'City' AS agency) TO '{path}' (FORMAT PARQUET)"
        ))
        .unwrap();
        restore(&conn, &parquet).unwrap();
        drop(conn);
        assert_eq!(db.list_pilots().unwrap().len(), 2);
        assert_eq!(Some(credentials_of(&db, "Jane")), jane.credentials);
    }

    #[test]
    fn upgrades_a_pilot_list_from_before_credentials() {
        let (dir, db) = open();
        db.conn
            .lock()
            .unwrap()
            .execute_batch(
                "DROP TABLE pilots;
                 CREATE TABLE pilots (id VARCHAR PRIMARY KEY, name VARCHAR NOT NULL,
                     pilot_id VARCHAR NOT NULL, agency VARCHAR NOT NULL,
                     created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP);
                 INSERT INTO pilots (id, name, pilot_id, agency) VALUES ('old', 'Jane', '1', '');",
            )
            .unwrap();
        drop(db);
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        assert_eq!(credentials_of(&db, "Jane"), PilotCredentials::default());
        let update = with(edit("", "Jane", "1"), Some(PilotType::Part107), "L-1", "");
        db.update_pilot("old", &update).unwrap();
        assert_eq!(Some(credentials_of(&db, "Jane")), update.credentials);
        // 4.15 can still add pilots after going back.
        db.conn
            .lock()
            .unwrap()
            .execute_batch(
                "INSERT INTO pilots (id, name, pilot_id, agency) VALUES ('b', 'Bob', '', '')",
            )
            .unwrap();
        assert_eq!(credentials_of(&db, "Bob"), PilotCredentials::default());
    }

    #[test]
    fn list_edits_are_checked() {
        let (_dir, db) = open();
        let jane = db.create_pilot(&edit("County", "Jane", "1")).unwrap();
        let bob = db.create_pilot(&edit("County", "Bob", "2")).unwrap();
        let taken = edit("COUNTY", "Someone", "1");
        assert!(matches!(
            db.create_pilot(&taken),
            Err(DatabaseError::PilotExists)
        ));
        assert!(matches!(
            db.update_pilot(&bob.id, &taken),
            Err(DatabaseError::PilotExists)
        ));
        db.update_pilot(&jane.id, &edit("County", "JANE", "1"))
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
        let bob = db.create_pilot(&edit("City", "Bob", "2")).unwrap();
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
        db.create_pilot(&edit("City", "Never Flew", "3")).unwrap();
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
        target
            .create_pilot(&edit("County", "Jane Doe", "1"))
            .unwrap();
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
        let jane = db.create_pilot(&edit("County", "Jane", "1")).unwrap();
        db.assign_pilot(&[1], Some(&jane.id)).unwrap();
        assert_eq!(pilot_of(&db, 1), Some(jane.details));
    }
}
