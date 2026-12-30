//! Equipment of one profile: what users recorded, joined with what flights used.

use super::{Database, DatabaseError};
use crate::equipment::{
    Equipment, EquipmentDetails, EquipmentKey, EquipmentType, NewEquipment,
};
use crate::import_row::ImportRow;
use duckdb::{params, Connection};
use std::collections::BTreeMap;
use std::path::Path;

/// Names and the retired mark are in `equipment_names`, which logs fill too.
const CREATE_EQUIPMENT: &str = "CREATE TABLE IF NOT EXISTS equipment (
    serial         VARCHAR NOT NULL,
    equipment_type VARCHAR NOT NULL,
    model          VARCHAR NOT NULL,
    agency         VARCHAR NOT NULL,
    notes          VARCHAR NOT NULL,
    updated_at     TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (serial, equipment_type)
);";

const CREATE_MAINTENANCE_LOGS: &str = "CREATE TABLE IF NOT EXISTS maintenance_logs (
    id               UUID PRIMARY KEY,
    equipment_type   VARCHAR NOT NULL CHECK (equipment_type IN ('battery', 'aircraft', 'payload')),
    serials          VARCHAR[] NOT NULL CHECK (len(serials) > 0),
    maintenance_date DATE NOT NULL,
    reset_at         BIGINT NOT NULL,         -- End of the chosen day, in UTC milliseconds
    recorded_at      BIGINT NOT NULL,         -- UTC milliseconds when the entry was saved
    comment          VARCHAR CHECK (length(comment) <= 200),
    service_id       VARCHAR,                 -- NULL for general maintenance
    service_name     VARCHAR                  -- As it was named when the entry was saved
);";

/// Every item used in every flight, oldest flight first.
const USED_EQUIPMENT: &str = r"
WITH used AS (
    SELECT id AS flight_id, 'aircraft' AS kind, upper(trim(drone_serial)) AS serial,
           drone_model AS model, NULL AS component
    FROM flights
    UNION ALL
    SELECT flight_id, 'battery', upper(trim(battery_serial)), NULL, NULL
    FROM flight_battery_usage
    UNION ALL
    SELECT d.flight_id, 'payload', upper(trim(json_extract_string(c.value, '$'))), NULL,
           regexp_replace(c.key, '[0-9]+$', '')
    FROM flight_details d, json_each(json_extract(d.metadata, '$.serials')) c
    WHERE NOT regexp_matches(c.key, '^(aircraft|battery|remoteController)[0-9]*$')
    UNION ALL
    SELECT flight_id, 'controller', serial, model, NULL
    FROM flight_controllers
)
SELECT u.kind, u.serial, u.flight_id, u.model, u.component, p.agency
FROM used u
JOIN flights f ON f.id = u.flight_id
LEFT JOIN pilots p ON p.id = f.pilot_ref
WHERE u.serial <> ''
ORDER BY f.start_time NULLS LAST, f.id, u.component";

type Items = BTreeMap<EquipmentKey, Equipment>;

pub(super) fn prepare_tables(conn: &Connection) -> Result<(), DatabaseError> {
    conn.execute_batch(CREATE_EQUIPMENT)?;
    conn.execute_batch(
        "ALTER TABLE equipment ADD COLUMN IF NOT EXISTS registration VARCHAR;
         ALTER TABLE equipment ADD COLUMN IF NOT EXISTS registration_expires DATE;",
    )?;
    conn.execute_batch(CREATE_MAINTENANCE_LOGS)?;
    allow_payload_maintenance(conn)?;
    conn.execute_batch(
        "ALTER TABLE maintenance_logs ADD COLUMN IF NOT EXISTS service_id VARCHAR;
         ALTER TABLE maintenance_logs ADD COLUMN IF NOT EXISTS service_name VARCHAR;",
    )?;
    Ok(())
}

/// Older databases only accept maintenance for aircraft and batteries. DuckDB
/// cannot change a CHECK, so copy the entries to a new table.
fn allow_payload_maintenance(conn: &Connection) -> Result<(), DatabaseError> {
    let outdated: bool = conn.query_row(
        "SELECT count(*) > 0 FROM duckdb_tables()
         WHERE database_name = current_database() AND table_name = 'maintenance_logs'
           AND NOT contains(sql, 'payload')",
        [],
        |row| row.get(0),
    )?;
    if !outdated {
        return Ok(());
    }
    log::info!("Migrating maintenance_logs table: allowing payloads");
    in_transaction(conn, || {
        let create = CREATE_MAINTENANCE_LOGS.replace("maintenance_logs", "maintenance_logs_new");
        conn.execute_batch(&format!(
            "{create}
             INSERT INTO maintenance_logs_new BY NAME SELECT * FROM maintenance_logs;
             DROP TABLE maintenance_logs;
             ALTER TABLE maintenance_logs_new RENAME TO maintenance_logs;"
        ))?;
        Ok(())
    })
}

pub(super) fn in_transaction(
    conn: &Connection,
    work: impl FnOnce() -> Result<(), DatabaseError>,
) -> Result<(), DatabaseError> {
    conn.execute_batch("BEGIN TRANSACTION")?;
    match work() {
        Ok(()) => Ok(conn.execute_batch("COMMIT")?),
        Err(error) => {
            let _ = conn.execute_batch("ROLLBACK");
            Err(error)
        }
    }
}

/// Add a backup's records. The backup wins, as it does for equipment names.
pub(super) fn restore(conn: &Connection, parquet: &Path) -> Result<(), DatabaseError> {
    conn.execute(
        "INSERT OR REPLACE INTO equipment BY NAME SELECT * FROM read_parquet(?)",
        params![parquet.to_string_lossy().as_ref()],
    )?;
    Ok(())
}

fn item(items: &mut Items, key: EquipmentKey) -> &mut Equipment {
    items
        .entry(key.clone())
        .or_insert_with(|| Equipment::new(key))
}

fn add_used(conn: &Connection, items: &mut Items) -> Result<(), DatabaseError> {
    let filled = |text: Option<String>| text.filter(|t| !t.trim().is_empty());
    let mut stmt = conn.prepare(USED_EQUIPMENT)?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let kind: String = row.get(0)?;
        let Some(kind) = EquipmentType::from_name(&kind) else {
            continue;
        };
        let serial = row.get(1)?;
        let entry = item(items, EquipmentKey { kind, serial });
        let flight_id: i64 = row.get(2)?;
        // One flight can name an item twice, such as a camera and its gimbal.
        if entry.flight_ids.last() != Some(&flight_id) {
            entry.flight_ids.push(flight_id);
        }
        if let Some(model) = filled(row.get(3)?) {
            entry.detected_model = Some(model);
        }
        if entry.component.is_none() {
            entry.component = row.get(4)?;
        }
        if entry.detected_agency.is_none() {
            entry.detected_agency = filled(row.get(5)?);
        }
    }
    Ok(())
}

fn add_recorded(conn: &Connection, items: &mut Items) -> Result<(), DatabaseError> {
    let mut stmt = conn.prepare(
        "SELECT equipment_type, serial, model, agency, notes,
                coalesce(registration, ''), registration_expires::VARCHAR
         FROM equipment",
    )?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let kind: String = row.get(0)?;
        let Some(kind) = EquipmentType::from_name(&kind) else {
            continue;
        };
        let serial = row.get(1)?;
        item(items, EquipmentKey { kind, serial }).details = EquipmentDetails {
            model: row.get(2)?,
            agency: row.get(3)?,
            notes: row.get(4)?,
            registration: row.get(5)?,
            registration_expires_on: row
                .get::<_, Option<String>>(6)?
                .and_then(|day| day.parse().ok()),
            ..Default::default()
        };
    }
    Ok(())
}

/// Names of items that are listed. A name alone does not list an item, because
/// it can be left over from deleted flights.
fn add_names(conn: &Connection, items: &mut Items) -> Result<(), DatabaseError> {
    let mut stmt =
        conn.prepare("SELECT equipment_type, serial, display_name FROM equipment_names")?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let kind: String = row.get(0)?;
        let Some(kind) = EquipmentType::from_name(&kind) else {
            continue;
        };
        let serial: String = row.get(1)?;
        let stored: String = row.get(2)?;
        if let Some(entry) = items.get_mut(&EquipmentKey { kind, serial }) {
            entry.details.read_display_name(&stored, &entry.key.serial);
        }
    }
    Ok(())
}

/// Every listed item.
pub(super) fn all(conn: &Connection) -> Result<Items, DatabaseError> {
    let mut items = Items::new();
    add_used(conn, &mut items)?;
    add_recorded(conn, &mut items)?;
    add_names(conn, &mut items)?;
    Ok(items)
}

/// Call it in a transaction, because it writes to two tables.
fn save(
    conn: &Connection,
    key: &EquipmentKey,
    details: &EquipmentDetails,
) -> Result<(), DatabaseError> {
    let kind = key.kind.as_str();
    conn.execute(
        "INSERT OR REPLACE INTO equipment (serial, equipment_type, model, agency, notes,
            registration, registration_expires, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?::DATE, CURRENT_TIMESTAMP)",
        params![
            key.serial,
            kind,
            details.model,
            details.agency,
            details.notes,
            details.registration,
            details.registration_expires_on.map(|day| day.to_string()),
        ],
    )?;
    let name = details.display_name(&key.serial);
    Database::save_equipment_name(conn, &key.serial, kind, &name)
}

impl Database {
    pub fn list_equipment(&self) -> Result<Vec<Equipment>, DatabaseError> {
        let conn = self.conn.lock().unwrap();
        Ok(all(&conn)?.into_values().collect())
    }

    /// Add an item that has not flown yet.
    pub fn create_equipment(
        &self,
        key: &EquipmentKey,
        details: &EquipmentDetails,
    ) -> Result<Equipment, DatabaseError> {
        let key = key.validated().map_err(DatabaseError::InvalidEquipment)?;
        let details = details
            .validated(key.kind)
            .map_err(DatabaseError::InvalidEquipment)?;
        let conn = self.conn.lock().unwrap();
        if all(&conn)?.contains_key(&key) {
            return Err(DatabaseError::EquipmentExists);
        }
        in_transaction(&conn, || save(&conn, &key, &details))?;
        let mut item = Equipment::new(key);
        item.details = details;
        Ok(item)
    }

    /// Replace what is recorded about an item, including one only seen in flights.
    pub fn update_equipment(
        &self,
        key: &EquipmentKey,
        details: &EquipmentDetails,
    ) -> Result<Equipment, DatabaseError> {
        let key = key.validated().map_err(DatabaseError::InvalidEquipment)?;
        let details = details
            .validated(key.kind)
            .map_err(DatabaseError::InvalidEquipment)?;
        let conn = self.conn.lock().unwrap();
        let mut item = all(&conn)?
            .remove(&key)
            .ok_or(DatabaseError::EquipmentNotFound)?;
        in_transaction(&conn, || save(&conn, &key, &details))?;
        item.details = details;
        Ok(item)
    }

    /// Add the items of a list and complete those already listed: filled fields
    /// win, blank ones keep what is recorded. Saves nothing when a row has a
    /// problem or `dry_run` is set. Returns one result per row.
    pub fn import_equipment(
        &self,
        rows: &[NewEquipment],
        dry_run: bool,
    ) -> Result<Vec<ImportRow>, DatabaseError> {
        let conn = self.conn.lock().unwrap();
        let mut listed = all(&conn)?;
        let mut seen: BTreeMap<EquipmentKey, usize> = BTreeMap::new();
        let mut changes = Vec::new();
        let mut results = Vec::with_capacity(rows.len());
        for (index, row) in rows.iter().enumerate() {
            let checked = row
                .key
                .validated()
                .and_then(|key| Ok((row.details.validated(key.kind)?, key)));
            let (details, key) = match checked {
                Ok(checked) => checked,
                Err(reason) => {
                    results.push(ImportRow::Invalid(reason));
                    continue;
                }
            };
            if let Some(&earlier) = seen.get(&key) {
                results.push(ImportRow::Repeats(earlier));
                continue;
            }
            seen.insert(key.clone(), index);
            let Some(current) = listed.remove(&key) else {
                results.push(ImportRow::Added);
                changes.push((key, details));
                continue;
            };
            let merged = details.or(current.details.clone());
            if merged == current.details {
                results.push(ImportRow::Unchanged);
            } else {
                results.push(ImportRow::Updated);
                changes.push((key, merged));
            }
        }
        if dry_run || results.iter().any(ImportRow::is_problem) {
            return Ok(results);
        }
        in_transaction(&conn, || {
            changes
                .iter()
                .try_for_each(|(key, details)| save(&conn, key, details))
        })?;
        Ok(results)
    }

    /// Remove an item without flights. Its maintenance history is kept.
    pub fn delete_equipment(&self, key: &EquipmentKey) -> Result<(), DatabaseError> {
        let key = key.validated().map_err(DatabaseError::InvalidEquipment)?;
        let conn = self.conn.lock().unwrap();
        let item = all(&conn)?
            .remove(&key)
            .ok_or(DatabaseError::EquipmentNotFound)?;
        if !item.flight_ids.is_empty() {
            return Err(DatabaseError::EquipmentHasFlights(item.flight_ids.len()));
        }
        let kind = key.kind.as_str();
        in_transaction(&conn, || {
            conn.execute(
                "DELETE FROM equipment WHERE serial = ? AND equipment_type = ?",
                params![key.serial, kind],
            )?;
            Database::save_equipment_name(&conn, &key.serial, kind, "")
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::flight_details::FlightDetails;
    use crate::models::{FlightMetadata, NewMaintenanceLog, ServiceRef};
    use serde_json::{json, Value};
    use EquipmentType::{Aircraft, Battery, Controller, Payload};

    fn open() -> (tempfile::TempDir, Database) {
        let dir = tempfile::tempdir().unwrap();
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        (dir, db)
    }

    /// A flight on the given day of 2026-01, with payload serials from its log.
    fn add_flight(db: &Database, id: i64, day: u32, agency: Option<&str>, serials: Value) {
        let pilot = agency.map(|a| json!({"name": "Pilot", "pilotId": "", "agency": a}));
        let flight: FlightMetadata = serde_json::from_value(json!({
            "id": id, "file_name": format!("{id}.csv"), "display_name": format!("{id}"),
            "file_hash": format!("hash-{id}"), "duration_secs": 60.0,
            "start_time": format!("2026-01-{day:02}T10:00:00Z"),
            "drone_model": format!("Model {day}"), "drone_serial": "air1", "battery_serial": "bat1",
            "point_count": 0, "photo_count": 0, "video_count": 0, "pilot": pilot,
        }))
        .unwrap();
        db.insert_flight(&flight).unwrap();
        let details = FlightDetails {
            serials,
            ..Default::default()
        };
        db.save_flight_details(id, &details).unwrap();
    }

    fn key(kind: EquipmentType, serial: &str) -> EquipmentKey {
        EquipmentKey {
            kind,
            serial: serial.into(),
        }
    }

    fn find(db: &Database, kind: EquipmentType, serial: &str) -> Option<Equipment> {
        let mut items = db.list_equipment().unwrap().into_iter();
        items.find(|item| item.key == key(kind, serial))
    }

    fn maintenance(kind: &str, serials: &[&str]) -> NewMaintenanceLog {
        NewMaintenanceLog {
            equipment_type: kind.into(),
            serials: serials.iter().map(|s| s.to_string()).collect(),
            maintenance_date: chrono::NaiveDate::from_ymd_opt(2026, 1, 5).unwrap(),
            reset_at: 1_767_657_599_999,
            comment: None,
            service: None,
        }
    }

    fn propellers() -> ServiceRef {
        ServiceRef {
            id: "p1".into(),
            name: "Propellers".into(),
        }
    }

    #[test]
    fn lists_everything_used_in_flights() {
        let (_dir, db) = open();
        let log = json!({
            "aircraft": "AIR1", "battery1": "BAT1", "remoteController": "RC1",
            "camera1": "cam1", "gimbal1": "CAM1", "gimbal2": "GIM2", "ssd": "", "camera2": null,
        });
        add_flight(&db, 1, 9, None, log.clone());
        add_flight(&db, 2, 3, None, json!({"camera1": "CAM1"}));
        let listed: Vec<_> = db.list_equipment().unwrap();
        let keys: Vec<_> = listed.iter().map(|item| item.key.clone()).collect();
        let expected = [
            key(Aircraft, "AIR1"),
            key(Battery, "BAT1"),
            key(Payload, "CAM1"),
            key(Payload, "GIM2"),
            key(Controller, "RC1"),
        ];
        assert_eq!(keys, expected);
        // Flight 2 was earlier; the latest model wins.
        assert_eq!(listed[0].flight_ids, [2, 1]);
        assert_eq!(listed[0].detected_model.as_deref(), Some("Model 9"));
        assert_eq!(listed[2].flight_ids, [2, 1]);
        assert_eq!(listed[2].component.as_deref(), Some("camera"));
        assert_eq!(listed[3].component.as_deref(), Some("gimbal"));
    }

    #[test]
    fn both_batteries_of_a_flight_are_listed() {
        let (_dir, db) = open();
        add_flight(&db, 1, 1, None, json!({}));
        db.conn
            .lock()
            .unwrap()
            .execute_batch(
                "INSERT INTO flight_batteries (flight_id, slot, serial) VALUES (1, 1, 'left'), (1, 2, 'right')",
            )
            .unwrap();
        for serial in ["LEFT", "RIGHT"] {
            assert_eq!(find(&db, Battery, serial).unwrap().flight_ids, [1]);
        }
        assert_eq!(find(&db, Battery, "BAT1"), None);
    }

    #[test]
    fn a_blank_agency_comes_from_the_first_pilot_who_has_one() {
        let (_dir, db) = open();
        let spare = key(Payload, "cam1");
        let details = EquipmentDetails::default();
        db.create_equipment(&spare, &details).unwrap();
        assert_eq!(find(&db, Payload, "CAM1").unwrap().detected_agency, None);

        let log = json!({"camera1": "CAM1"});
        add_flight(&db, 1, 1, None, log.clone());
        add_flight(&db, 2, 2, Some(""), log.clone());
        assert_eq!(find(&db, Payload, "CAM1").unwrap().detected_agency, None);
        add_flight(&db, 3, 4, Some("City"), log.clone());
        add_flight(&db, 4, 3, Some("County"), log);
        for (kind, serial) in [(Aircraft, "AIR1"), (Battery, "BAT1"), (Payload, "CAM1")] {
            let item = find(&db, kind, serial).unwrap();
            assert_eq!(item.detected_agency.as_deref(), Some("County"));
            assert_eq!(item.details.agency, "");
        }

        let set = EquipmentDetails {
            agency: "State".into(),
            ..Default::default()
        };
        let updated = db.update_equipment(&spare, &set).unwrap();
        assert_eq!(updated.details.agency, "State");
        assert_eq!(find(&db, Payload, "CAM1"), Some(updated));
    }

    #[test]
    fn records_are_checked_and_share_names_with_the_rest_of_the_app() {
        let (_dir, db) = open();
        add_flight(&db, 1, 1, None, json!({}));
        let details = EquipmentDetails {
            name: "Truck 4".into(),
            model: "Matrice".into(),
            notes: "In the van".into(),
            ..Default::default()
        };
        assert!(matches!(
            db.create_equipment(&key(Aircraft, " air1 "), &details),
            Err(DatabaseError::EquipmentExists)
        ));
        assert!(matches!(
            db.create_equipment(&key(Aircraft, " "), &details),
            Err(DatabaseError::InvalidEquipment(_))
        ));
        assert!(matches!(
            db.update_equipment(&key(Battery, "AIR1"), &details),
            Err(DatabaseError::EquipmentNotFound)
        ));

        let retired = EquipmentDetails {
            retired: true,
            ..details.clone()
        };
        db.update_equipment(&key(Aircraft, "air1"), &retired)
            .unwrap();
        let names = db.get_equipment_names("aircraft").unwrap();
        assert_eq!(names, [("AIR1".to_string(), "Truck 4 [X]".to_string())]);
        assert_eq!(find(&db, Aircraft, "AIR1").unwrap().details, retired);
        db.set_equipment_name("AIR1", "aircraft", "Truck 5")
            .unwrap();
        let renamed = find(&db, Aircraft, "AIR1").unwrap().details;
        assert_eq!((renamed.name.as_str(), renamed.retired), ("Truck 5", false));

        assert!(matches!(
            db.delete_equipment(&key(Aircraft, "AIR1")),
            Err(DatabaseError::EquipmentHasFlights(1))
        ));
        let spare = key(Battery, "SPARE");
        db.create_equipment(&spare, &details).unwrap();
        db.delete_equipment(&spare).unwrap();
        assert_eq!(find(&db, Battery, "SPARE"), None);
        assert!(db.get_equipment_names("battery").unwrap().is_empty());
        assert!(matches!(
            db.delete_equipment(&spare),
            Err(DatabaseError::EquipmentNotFound)
        ));
    }

    #[test]
    fn payload_maintenance_takes_one_serial() {
        let (_dir, db) = open();
        let saved = db
            .add_maintenance_log(maintenance("payload", &["cam1"]))
            .unwrap();
        assert_eq!(db.get_maintenance_logs().unwrap(), [saved]);
        for bad in [
            maintenance("payload", &["A", "B"]),
            maintenance("drone", &["A"]),
        ] {
            assert!(matches!(
                db.add_maintenance_log(bad),
                Err(DatabaseError::InvalidMaintenance(_))
            ));
        }
    }

    #[test]
    fn maintenance_names_its_service() {
        let (dir, source) = open();
        let entry = |service| NewMaintenanceLog {
            service: Some(service),
            ..maintenance("aircraft", &["A"])
        };
        let padded = ServiceRef {
            id: " p1 ".into(),
            name: " Propellers ".into(),
        };
        let saved = source.add_maintenance_log(entry(padded)).unwrap();
        assert_eq!(saved.service, Some(propellers()));
        for (id, name) in [
            ("", "x"),
            ("p1", " "),
            ("p1", &*"x".repeat(101)),
            (&*"i".repeat(65), "x"),
        ] {
            let service = ServiceRef {
                id: id.into(),
                name: name.into(),
            };
            assert!(matches!(
                source.add_maintenance_log(entry(service)),
                Err(DatabaseError::InvalidMaintenance(_))
            ));
        }
        let backup = dir.path().join("test.backup");
        source.export_backup(&backup).unwrap();
        let (_target_dir, target) = open();
        target.import_backup(&backup).unwrap();
        assert_eq!(target.get_maintenance_logs().unwrap(), [saved]);
    }

    #[test]
    fn a_backup_restores_records_without_duplicates() {
        let (dir, source) = open();
        let details = EquipmentDetails {
            name: "Thermal".into(),
            agency: "County".into(),
            retired: true,
            ..Default::default()
        };
        let camera = key(Payload, "CAM1");
        source.create_equipment(&camera, &details).unwrap();
        source
            .add_maintenance_log(maintenance("payload", &["CAM1"]))
            .unwrap();
        let backup = dir.path().join("test.backup");
        source.export_backup(&backup).unwrap();

        let (_target_dir, target) = open();
        let own = key(Battery, "OWN");
        target
            .create_equipment(&own, &EquipmentDetails::default())
            .unwrap();
        for _ in 0..2 {
            target.import_backup(&backup).unwrap();
            assert_eq!(target.list_equipment().unwrap().len(), 2);
            assert_eq!(find(&target, Payload, "CAM1").unwrap().details, details);
            assert_eq!(target.get_maintenance_logs().unwrap().len(), 1);
        }
    }

    fn registered() -> EquipmentDetails {
        EquipmentDetails {
            registration: "FA3ABC1234".into(),
            registration_expires_on: chrono::NaiveDate::from_ymd_opt(2027, 5, 1),
            ..Default::default()
        }
    }

    fn aircraft(serial: &str, details: EquipmentDetails) -> NewEquipment {
        NewEquipment {
            key: key(Aircraft, serial),
            details,
        }
    }

    #[test]
    fn imports_a_list_completely_or_not_at_all() {
        use ImportRow::*;
        let (_dir, db) = open();
        add_flight(&db, 1, 9, Some("County"), json!({}));
        let own = EquipmentDetails {
            name: "Truck 4".into(),
            notes: "Keep".into(),
            retired: true,
            ..Default::default()
        };
        db.update_equipment(&key(Aircraft, "AIR1"), &own).unwrap();
        db.create_equipment(&key(Aircraft, "SAME"), &registered())
            .unwrap();
        // The same serial as a battery is another item.
        db.create_equipment(&key(Battery, "NEW"), &EquipmentDetails::default())
            .unwrap();
        let good = || {
            vec![
                aircraft(" air1 ", registered()),
                aircraft("same", EquipmentDetails::default()),
                aircraft("new", registered()),
            ]
        };
        let expected = [Updated, Unchanged, Added];

        let mut bad = good();
        bad.push(aircraft(" ", registered()));
        bad.push(aircraft("NEW", registered()));
        let before = db.list_equipment().unwrap();
        let results = db.import_equipment(&bad, false).unwrap();
        assert_eq!(results[..3], expected);
        assert_eq!(
            results[3..],
            [Invalid("enter a serial number"), Repeats(2)]
        );
        assert_eq!(db.import_equipment(&good(), true).unwrap(), expected);
        assert_eq!(db.list_equipment().unwrap(), before);

        assert_eq!(db.import_equipment(&good(), false).unwrap(), expected);
        let merged = find(&db, Aircraft, "AIR1").unwrap();
        assert_eq!(merged.details, registered().or(own));
        assert_eq!(merged.details.notes, "Keep");
        assert!(merged.details.retired);
        assert_eq!(merged.flight_ids, [1]);
        assert_eq!(find(&db, Aircraft, "NEW").unwrap().details, registered());
        let again = db.import_equipment(&good(), false).unwrap();
        assert_eq!(again, [Unchanged, Unchanged, Unchanged]);
    }

    #[test]
    fn flights_fill_in_an_imported_aircraft() {
        let (_dir, db) = open();
        let named = EquipmentDetails {
            name: "Truck 4".into(),
            ..registered()
        };
        db.import_equipment(&[aircraft("AIR1", named.clone())], false)
            .unwrap();
        assert!(find(&db, Aircraft, "AIR1").unwrap().flight_ids.is_empty());
        add_flight(&db, 1, 9, Some("County"), json!({"aircraft": "AIR1"}));
        let item = find(&db, Aircraft, "AIR1").unwrap();
        assert_eq!(item.details, named);
        assert_eq!(item.flight_ids, [1]);
        assert_eq!(item.detected_model.as_deref(), Some("Model 9"));
        assert_eq!(item.detected_agency.as_deref(), Some("County"));
    }

    #[test]
    fn a_registration_is_kept_and_restored() {
        let (dir, source) = open();
        let drone = key(Aircraft, "AIR1");
        source.create_equipment(&drone, &registered()).unwrap();
        assert_eq!(
            find(&source, Aircraft, "AIR1").unwrap().details,
            registered()
        );
        assert!(matches!(
            source.create_equipment(&key(Battery, "BAT1"), &registered()),
            Err(DatabaseError::InvalidEquipment(_))
        ));
        let backup = dir.path().join("test.backup");
        source.export_backup(&backup).unwrap();
        let (_target_dir, target) = open();
        target.import_backup(&backup).unwrap();
        assert_eq!(
            find(&target, Aircraft, "AIR1").unwrap().details,
            registered()
        );

        let blank = EquipmentDetails::default();
        source.update_equipment(&drone, &blank).unwrap();
        assert_eq!(find(&source, Aircraft, "AIR1").unwrap().details, blank);
    }

    #[test]
    fn a_backup_without_registrations_keeps_the_own_one() {
        let (dir, source) = open();
        let drone = key(Aircraft, "AIR1");
        let noted = EquipmentDetails {
            notes: "Old".into(),
            ..Default::default()
        };
        source.create_equipment(&drone, &noted).unwrap();
        let old_backup = |db: &Database| {
            db.conn
                .lock()
                .unwrap()
                .execute_batch(
                    "ALTER TABLE equipment DROP COLUMN registration;
                     ALTER TABLE equipment DROP COLUMN registration_expires;",
                )
                .unwrap();
        };
        old_backup(&source);
        let backup = dir.path().join("test.backup");
        source.export_backup(&backup).unwrap();

        let (_target_dir, target) = open();
        target.create_equipment(&drone, &registered()).unwrap();
        target.import_backup(&backup).unwrap();
        let expected = EquipmentDetails {
            notes: "Old".into(),
            ..registered()
        };
        assert_eq!(find(&target, Aircraft, "AIR1").unwrap().details, expected);

        // The next start adds the columns to an older database.
        drop(source);
        let upgraded = Database::new(dir.path().to_path_buf(), "default").unwrap();
        assert_eq!(find(&upgraded, Aircraft, "AIR1").unwrap().details, noted);
    }

    #[test]
    fn upgrades_a_database_from_before_the_equipment_list() {
        let (dir, db) = open();
        let old_check = "CREATE TABLE maintenance_logs (
            id UUID PRIMARY KEY,
            equipment_type VARCHAR NOT NULL CHECK (equipment_type IN ('battery', 'aircraft')),
            serials VARCHAR[] NOT NULL CHECK (len(serials) > 0),
            maintenance_date DATE NOT NULL, reset_at BIGINT NOT NULL,
            recorded_at BIGINT NOT NULL, comment VARCHAR CHECK (length(comment) <= 200)
        );
        INSERT INTO maintenance_logs VALUES (
            '6f1f2f0e-0000-4000-8000-000000000001', 'battery', ['A', 'B'],
            '2026-01-05', 1767657599999, 1767657599999, 'Old');";
        db.conn
            .lock()
            .unwrap()
            .execute_batch(&format!(
                "DROP TABLE equipment; DROP TABLE maintenance_logs; {old_check}"
            ))
            .unwrap();
        drop(db);

        // The second start must leave the migrated table alone.
        for _ in 0..2 {
            let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
            let logs = db.get_maintenance_logs().unwrap();
            let old = logs
                .iter()
                .find(|log| log.comment.as_deref() == Some("Old"));
            assert_eq!(old.unwrap().serials, ["A", "B"]);
            assert_eq!(old.unwrap().service, None);
            db.add_maintenance_log(NewMaintenanceLog {
                service: Some(propellers()),
                ..maintenance("payload", &["CAM1"])
            })
            .unwrap();
            assert!(db.list_equipment().unwrap().is_empty());
        }
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        assert_eq!(db.get_maintenance_logs().unwrap().len(), 3);
    }
}
