//! The crew of each flight of one profile.

use super::flight_record::FlightRecords;
use super::{pilot_store, Database, DatabaseError};
use crate::crew::{validated, CrewEntry, CrewMember};
use crate::pilots::Pilot;
use duckdb::{params, Connection, OptionalExt};
use std::collections::{HashMap, HashSet};

pub(super) const CREWS: FlightRecords = FlightRecords {
    table: "flight_crew",
    column: "crew",
};

fn entries(conn: &Connection) -> Result<HashMap<i64, Vec<CrewEntry>>, DatabaseError> {
    CREWS.load(conn)
}

/// Leaves out pilots who are no longer listed, and anyone listed twice because
/// two pilot records became one.
fn with_pilots(crew: Vec<CrewEntry>, pilots: &HashMap<String, Pilot>) -> Vec<CrewMember> {
    let mut seen = HashSet::new();
    crew.into_iter()
        .filter_map(|entry| {
            let pilot = match &entry.pilot {
                Some(id) if !seen.insert(id.clone()) => return None,
                Some(id) => Some(pilots.get(id)?.clone()),
                None => None,
            };
            Some(CrewMember {
                role: entry.role,
                pilot,
                name: entry.name,
            })
        })
        .collect()
}

/// The crews of all flights that have one.
pub(super) fn by_flight(
    conn: &Connection,
    pilots: &HashMap<String, Pilot>,
) -> Result<HashMap<i64, Vec<CrewMember>>, DatabaseError> {
    let crews = entries(conn)?.into_iter();
    Ok(crews
        .map(|(flight, crew)| (flight, with_pilots(crew, pilots)))
        .collect())
}

/// In how many flights each listed pilot was a crew member.
pub(super) fn flights_by_pilot(conn: &Connection) -> Result<HashMap<String, i64>, DatabaseError> {
    let mut counts = HashMap::new();
    for crew in entries(conn)?.into_values() {
        let people: HashSet<String> = crew.into_iter().filter_map(|entry| entry.pilot).collect();
        for id in people {
            *counts.entry(id).or_insert(0) += 1;
        }
    }
    Ok(counts)
}

/// On how many flights both pilots took part, flying or in the crew.
pub(super) fn flights_together(
    conn: &Connection,
    one: &str,
    other: &str,
) -> Result<i64, DatabaseError> {
    let mut stmt = conn.prepare("SELECT id, pilot_ref FROM flights WHERE pilot_ref IN (?, ?)")?;
    let flown: HashMap<i64, String> = stmt
        .query_map(params![one, other], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<Result<_, _>>()?;
    let together = entries(conn)?.into_iter().filter(|(flight, crew)| {
        let took_part = |pilot: &str| {
            flown.get(flight).is_some_and(|id| id == pilot)
                || crew
                    .iter()
                    .any(|entry| entry.pilot.as_deref() == Some(pilot))
        };
        took_part(one) && took_part(other)
    });
    Ok(together.count() as i64)
}

/// Put crew members of a backup or a merged pilot under the record ID their pilot has here.
pub(super) fn replace_pilot(conn: &Connection, from: &str, to: &str) -> Result<(), DatabaseError> {
    conn.execute(
        "UPDATE flight_crew SET crew = replace(crew, ?, ?) WHERE contains(crew, ?)",
        params![from, to, from],
    )?;
    Ok(())
}

impl Database {
    /// Replace the crew of a flight. Returns it as shown with the flight.
    pub fn set_crew(
        &self,
        flight_id: i64,
        crew: &[CrewEntry],
    ) -> Result<Vec<CrewMember>, DatabaseError> {
        let crew = validated(crew).map_err(DatabaseError::InvalidCrew)?;
        let conn = self.conn.lock().unwrap();
        let flown_by: Option<String> = conn
            .query_row(
                "SELECT pilot_ref FROM flights WHERE id = ?",
                params![flight_id],
                |row| row.get(0),
            )
            .optional()?
            .ok_or(DatabaseError::FlightNotFound(flight_id))?;
        let pilots = pilot_store::by_id(&conn)?;
        for id in crew.iter().filter_map(|entry| entry.pilot.as_ref()) {
            if !pilots.contains_key(id) {
                return Err(DatabaseError::PilotNotFound);
            }
            if flown_by.as_ref() == Some(id) {
                return Err(DatabaseError::InvalidCrew(
                    "the pilot of the flight is not part of its crew",
                ));
            }
        }
        CREWS.save(
            &conn,
            flight_id,
            Some(&crew).filter(|crew| !crew.is_empty()),
        )?;
        Ok(with_pilots(crew, &pilots))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::FlightMetadata;
    use crate::pilots::{PilotDetails, PilotEdit};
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

    fn add_pilot(db: &Database, name: &str) -> String {
        let details = PilotDetails {
            name: name.into(),
            ..Default::default()
        };
        let edit = PilotEdit {
            details,
            credentials: None,
        };
        db.create_pilot(&edit).unwrap().id
    }

    fn crew(value: Value) -> Vec<CrewEntry> {
        serde_json::from_value(value).unwrap()
    }

    /// Names and roles, as one flight and as the list show them.
    fn shown(db: &Database, flight: i64) -> Vec<(String, Value)> {
        let one = db.get_flight_by_id(flight).unwrap().crew;
        let listed = db.get_all_flights().unwrap();
        assert_eq!(listed.iter().find(|f| f.id == flight).unwrap().crew, one);
        one.into_iter()
            .map(|m| (m.pilot.map_or(m.name, |p| p.details.name), json!(m.role)))
            .collect()
    }

    fn people(list: &[(&str, &str)]) -> Vec<(String, Value)> {
        list.iter()
            .map(|(name, role)| ((*name).to_owned(), json!(role)))
            .collect()
    }

    #[test]
    fn a_flight_has_listed_and_typed_crew() {
        let (_dir, db) = open();
        add_flight(&db, 1, Some("h1"));
        add_flight(&db, 2, Some("h2"));
        let (ann, bob) = (add_pilot(&db, "Ann"), add_pilot(&db, "Bob"));
        db.assign_pilot(&[1], Some(&ann)).unwrap();
        db.set_crew(
            1,
            &crew(json!([
                {"role": "visualObserver", "pilot": bob}, {"role": "other", "name": "Cy"}
            ])),
        )
        .unwrap();
        assert_eq!(
            shown(&db, 1),
            people(&[("Bob", "visualObserver"), ("Cy", "other")])
        );
        assert!(shown(&db, 2).is_empty());

        // Being crew is not flying, and keeps the record from being deleted.
        let listed = db.list_pilots().unwrap();
        let entry = listed.iter().find(|p| p.pilot.id == bob).unwrap();
        assert_eq!((entry.flight_count, entry.crew_count), (0, 1));
        assert!(matches!(
            db.delete_pilot(&bob),
            Err(DatabaseError::PilotInCrew(1))
        ));
        for (flight, bad) in [
            (1, json!([{"role": "other", "pilot": ann}])),
            (1, json!([{"role": "other", "pilot": "nobody"}])),
            (9, json!([])),
        ] {
            assert!(db.set_crew(flight, &crew(bad)).is_err());
        }
        assert_eq!(shown(&db, 1).len(), 2);
        db.set_crew(1, &[]).unwrap();
        assert!(shown(&db, 1).is_empty());
        db.delete_pilot(&bob).unwrap();
    }

    #[test]
    fn the_crew_returns_when_the_log_is_imported_again() {
        let (_dir, db) = open();
        add_flight(&db, 1, Some("h1"));
        add_flight(&db, 2, None);
        for flight in [1, 2] {
            db.set_crew(flight, &crew(json!([{"role": "other", "name": "Cy"}])))
                .unwrap();
            db.delete_flight(flight).unwrap();
        }
        add_flight(&db, 7, Some("h1"));
        add_flight(&db, 8, None);
        assert_eq!(shown(&db, 7), people(&[("Cy", "other")]));
        assert!(shown(&db, 8).is_empty());
        db.set_crew(7, &crew(json!([{"role": "instructor", "name": "Di"}])))
            .unwrap();
        assert_eq!(shown(&db, 7), people(&[("Di", "instructor")]));
    }

    #[test]
    fn a_backup_restores_the_crew() {
        let (dir, db) = open();
        add_flight(&db, 1, Some("h1"));
        let bob = add_pilot(&db, "Bob");
        let first = crew(json!([{"role": "payloadOperator", "pilot": bob}]));
        db.set_crew(1, &first).unwrap();
        let backup = dir.path().join("test.backup");
        db.export_backup(&backup).unwrap();
        db.set_crew(1, &crew(json!([{"role": "other", "name": "Cy"}])))
            .unwrap();
        db.import_backup(&backup).unwrap();
        assert_eq!(shown(&db, 1), people(&[("Bob", "payloadOperator")]));

        // Bob is already listed there under another record ID.
        let (_other_dir, other) = open();
        let other_bob = add_pilot(&other, "Bob");
        for _ in 0..2 {
            other.import_backup(&backup).unwrap();
            assert_eq!(shown(&other, 1), people(&[("Bob", "payloadOperator")]));
        }
        assert!(matches!(
            other.delete_pilot(&other_bob),
            Err(DatabaseError::PilotInCrew(1))
        ));
        assert_eq!(other.list_pilots().unwrap().len(), 1);
    }
}
