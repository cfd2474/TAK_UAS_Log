//! Health of flights. The figures of each battery take a while to work out, so
//! they are kept, and only missing ones are calculated.

use super::{Database, DatabaseError};
use crate::flight_details::FlightDetails;
use crate::health::{
    message_level, BatteryFigures, BatteryHealth, BatteryReading, FlightHealth, HealthAlert,
};
use duckdb::{params, Connection};
use std::collections::{BTreeMap, HashMap};

/// Batteries calculated before other requests get a turn.
const BATCH: usize = 20;
const PAUSE: std::time::Duration = std::time::Duration::from_millis(5);

/// Everything in `battery_health` can be calculated again, so it is not in
/// backups. Change the table's name when the figures change.
const CREATE_TABLES: &str = "
CREATE TABLE IF NOT EXISTS battery_health (
    flight_id BIGINT NOT NULL,
    slot      INTEGER NOT NULL,
    figures   VARCHAR NOT NULL,
    PRIMARY KEY (flight_id, slot)
);
CREATE OR REPLACE VIEW flight_packs AS
    SELECT f.id AS flight_id, coalesce(b.slot, 1) AS slot,
           nullif(upper(trim(coalesce(nullif(trim(b.serial), ''),
               CASE WHEN count(*) OVER (PARTITION BY f.id) = 1 THEN f.battery_serial END))), '') AS serial,
           coalesce(b.cycle_count, CASE WHEN coalesce(b.slot, 1) = 1 THEN f.cycle_count END) AS cycle_count,
           coalesce(b.battery_life, CASE WHEN coalesce(b.slot, 1) = 1 THEN f.battery_life END) AS battery_life
    FROM flights f LEFT JOIN flight_batteries b ON b.flight_id = f.id;
CREATE OR REPLACE VIEW flight_controllers AS
    SELECT * FROM (
        SELECT f.id AS flight_id,
               nullif(upper(trim(coalesce(nullif(trim(f.rc_serial), ''),
                   json_extract_string(d.metadata, '$.serials.remoteController')))), '') AS serial,
               json_extract_string(d.metadata, '$.software.controllerModel') AS model
        FROM flights f LEFT JOIN flight_details d ON d.flight_id = f.id
    ) WHERE serial IS NOT NULL;";

/// All flights, or the one given twice.
const WHERE_FLIGHT: &str = "(? IS NULL OR f.id = ?)";

pub(super) fn prepare_tables(conn: &Connection) -> Result<(), DatabaseError> {
    Ok(conn.execute_batch(CREATE_TABLES)?)
}

/// Forget the figures of a flight whose data changes, or of all flights.
pub(super) fn forget(conn: &Connection, flight_id: Option<i64>) -> Result<(), DatabaseError> {
    conn.execute(
        "DELETE FROM battery_health WHERE ? IS NULL OR flight_id = ?",
        params![flight_id, flight_id],
    )?;
    Ok(())
}

fn readings(
    conn: &Connection,
    sql: &str,
    parameters: impl duckdb::Params,
) -> Result<Vec<BatteryReading>, DatabaseError> {
    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map(parameters, |row| {
        let cells: Option<String> = row.get(0)?;
        Ok(BatteryReading {
            cells: cells
                .and_then(|text| serde_json::from_str(&text).ok())
                .unwrap_or_default(),
            temperature: row.get(1)?,
            full_capacity: row.get(2)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn calculate(
    conn: &Connection,
    flight_id: i64,
    slot: i32,
) -> Result<BatteryFigures, DatabaseError> {
    let own = readings(
        conn,
        "SELECT CASE WHEN json_extract_string(payload, '$.isCellVoltageEstimated') IS DISTINCT FROM 'true'
                     THEN json_extract(payload, '$.cellVoltages')::VARCHAR END,
                try_cast(json_extract_string(payload, '$.temperature') AS DOUBLE),
                try_cast(json_extract_string(payload, '$.fullCapacity') AS DOUBLE)
         FROM flight_detail_samples WHERE flight_id = ? AND kind = 'battery' AND slot = ?",
        params![flight_id, slot],
    )?;
    if !own.is_empty() || slot != 1 {
        return Ok(BatteryFigures::from_readings(&own));
    }
    let shared = readings(
        conn,
        "SELECT cell_voltages, battery_temp::DOUBLE, battery_full_capacity::DOUBLE
         FROM telemetry WHERE flight_id = ?",
        params![flight_id],
    )?;
    Ok(BatteryFigures::from_readings(&shared))
}

/// Calculate a few missing batteries. False when none are left.
fn calculate_missing(conn: &Connection, flight_id: Option<i64>) -> Result<bool, DatabaseError> {
    let missing: Vec<(i64, i32)> = conn
        .prepare(&format!(
            "SELECT p.flight_id, p.slot FROM flight_packs p JOIN flights f ON f.id = p.flight_id
             WHERE {WHERE_FLIGHT} AND NOT EXISTS (
                 SELECT 1 FROM battery_health h WHERE h.flight_id = p.flight_id AND h.slot = p.slot)
             LIMIT {BATCH}"
        ))?
        .query_map(params![flight_id, flight_id], |row| {
            Ok((row.get(0)?, row.get(1)?))
        })?
        .collect::<Result<_, _>>()?;
    for (flight_id, slot) in &missing {
        let figures = calculate(conn, *flight_id, *slot)?;
        let text = serde_json::to_string(&figures)
            .map_err(|error| DatabaseError::Worker(error.to_string()))?;
        conn.execute(
            "INSERT INTO battery_health VALUES (?, ?, ?)",
            params![flight_id, slot, text],
        )?;
    }
    Ok(missing.len() == BATCH)
}

fn alerts(
    conn: &Connection,
    flight_id: Option<i64>,
) -> Result<HashMap<i64, Vec<HealthAlert>>, DatabaseError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT m.flight_id, trim(m.code), m.message, m.message_type, count(*), min(m.timestamp_ms)
         FROM flight_messages m JOIN flights f ON f.id = m.flight_id
         WHERE {WHERE_FLIGHT} AND trim(m.code) <> ''
           AND m.message_type IN ('warn', 'warning', 'caution')
         GROUP BY ALL ORDER BY min(m.timestamp_ms), trim(m.code)"
    ))?;
    let mut found: HashMap<i64, Vec<HealthAlert>> = HashMap::new();
    let mut rows = stmt.query(params![flight_id, flight_id])?;
    while let Some(row) = rows.next()? {
        let message_type: String = row.get(3)?;
        found.entry(row.get(0)?).or_default().push(HealthAlert {
            code: row.get(1)?,
            message: row.get(2)?,
            level: message_level(&message_type),
            count: row.get(4)?,
            first_ms: row.get(5)?,
        });
    }
    Ok(found)
}

fn batteries(
    conn: &Connection,
    flight_id: Option<i64>,
) -> Result<HashMap<i64, Vec<BatteryHealth>>, DatabaseError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT p.flight_id, p.slot, p.serial, p.cycle_count, p.battery_life, h.figures
         FROM flight_packs p JOIN flights f ON f.id = p.flight_id
         LEFT JOIN battery_health h ON h.flight_id = p.flight_id AND h.slot = p.slot
         WHERE {WHERE_FLIGHT} ORDER BY p.slot"
    ))?;
    let mut found: HashMap<i64, Vec<BatteryHealth>> = HashMap::new();
    let mut rows = stmt.query(params![flight_id, flight_id])?;
    while let Some(row) = rows.next()? {
        let figures: Option<String> = row.get(5)?;
        let battery = BatteryHealth {
            slot: row.get::<_, i32>(1)? as u8,
            serial: row.get(2)?,
            cycle_count: row.get(3)?,
            battery_life: row.get(4)?,
            figures: figures
                .and_then(|text| serde_json::from_str(&text).ok())
                .unwrap_or_default(),
            findings: Vec::new(),
            level: None,
        };
        // Flights entered by hand have no battery to speak of.
        if battery.serial.is_some() || battery.figures != BatteryFigures::default() {
            found.entry(row.get(0)?).or_default().push(battery);
        }
    }
    Ok(found)
}

fn read(conn: &Connection, flight_id: Option<i64>) -> Result<Vec<FlightHealth>, DatabaseError> {
    let mut alerts = alerts(conn, flight_id)?;
    let mut batteries = batteries(conn, flight_id)?;
    let mut stmt = conn.prepare(&format!(
        "SELECT f.id, nullif(upper(trim(f.drone_serial)), ''), c.serial, d.metadata,
                EXISTS (SELECT 1 FROM flight_messages m WHERE m.flight_id = f.id)
         FROM flights f
         LEFT JOIN flight_details d ON d.flight_id = f.id
         LEFT JOIN flight_controllers c ON c.flight_id = f.id
         WHERE {WHERE_FLIGHT} ORDER BY f.start_time DESC NULLS LAST, f.id DESC"
    ))?;
    let mut flights = Vec::new();
    let mut rows = stmt.query(params![flight_id, flight_id])?;
    while let Some(row) = rows.next()? {
        let id: i64 = row.get(0)?;
        let metadata: Option<String> = row.get(3)?;
        let details: FlightDetails = metadata
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        let mut flight = FlightHealth {
            flight_id: id,
            aircraft_serial: row.get(1)?,
            controller_serial: row.get(2)?,
            aircraft_level: None,
            aircraft_alerts: Vec::new(),
            battery_alerts: Vec::new(),
            batteries: batteries.remove(&id).unwrap_or_default(),
            firmware: firmware(&details),
            software: details.software,
        };
        flight.add_alerts(alerts.remove(&id).unwrap_or_default(), row.get(4)?);
        for battery in &mut flight.batteries {
            battery.assess(&details.battery_faults, &flight.battery_alerts);
        }
        flights.push(flight);
    }
    Ok(flights)
}

fn firmware(details: &FlightDetails) -> BTreeMap<String, String> {
    let versions = details.firmware.as_object().into_iter().flatten();
    versions
        .filter_map(|(part, version)| {
            let version = version.as_str()?.trim();
            (!version.is_empty()).then(|| (part.clone(), version.to_owned()))
        })
        .collect()
}

impl Database {
    fn health(&self, flight_id: Option<i64>) -> Result<Vec<FlightHealth>, DatabaseError> {
        // The first time can take a while, so let other requests have the
        // connection between batches.
        while calculate_missing(&self.conn.lock().unwrap(), flight_id)? {
            std::thread::sleep(PAUSE);
        }
        read(&self.conn.lock().unwrap(), flight_id)
    }

    /// Health in one flight, with every battery cell.
    pub fn flight_health(&self, flight_id: i64) -> Result<FlightHealth, DatabaseError> {
        let flight = self.health(Some(flight_id))?.pop();
        flight.ok_or(DatabaseError::FlightNotFound(flight_id))
    }

    /// Health in every flight, newest first.
    pub fn fleet_health(&self) -> Result<Vec<FlightHealth>, DatabaseError> {
        let mut flights = self.health(None)?;
        let batteries = flights.iter_mut().flat_map(|f| &mut f.batteries);
        for balance in batteries.filter_map(|b| b.figures.balance.as_mut()) {
            balance.cells.clear();
        }
        Ok(flights)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::health::HealthLevel;
    use serde_json::json;

    fn open() -> (tempfile::TempDir, Database) {
        let dir = tempfile::tempdir().unwrap();
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        (dir, db)
    }

    fn run(db: &Database, sql: &str) {
        db.conn.lock().unwrap().execute_batch(sql).unwrap();
    }

    /// Flight 1 has one battery and flight 2, a day later, has two.
    fn add_flights(db: &Database) {
        run(
            db,
            r#"
            INSERT INTO flights (id, file_name, display_name, start_time, drone_serial, battery_serial, cycle_count, rc_serial) VALUES
                (1, 'one', 'one', '2026-01-01', 'air1', 'solo', 12, ' rc1 '),
                (2, 'two', 'two', '2026-01-02', 'air1', 'left', 40, NULL);
            INSERT INTO telemetry (flight_id, timestamp_ms, cell_voltages, battery_temp) VALUES
                (1, 0, '[4.0,3.99]', 20), (1, 100, 'broken', 31), (1, 200, '[3.9,3.89]', 25),
                (2, 0, '[4.0,3.9]', 20);
            INSERT INTO flight_messages (flight_id, timestamp_ms, message_type, message, code) VALUES
                (1, 5, 'tip', 'Flight mode: GPS', NULL),
                (2, 10, 'warn', 'Motor', '0x16100001'), (2, 20, 'warn', 'Motor', '0x16100001'),
                (2, 30, 'caution', 'Battery', '0x110B0002'), (2, 40, 'caution', 'No code', ' ');
            "#,
        );
        let details: FlightDetails = serde_json::from_value(json!({
            "serials": {"battery1": "left", "battery2": "right", "remoteController": "rc2"},
            "firmware": {"aircraft": " 1.2 ", "battery1": null, "battery2": ""},
            "software": {"appVersion": "1.42", "controllerModel": "Synthetic RC"},
            "batteryFaults": [{"slot": 2, "fault": "cellDamaged", "cell": 1, "timestampMs": 7}],
            "batteries": [{"slot": 1, "serial": "left"}, {"slot": 2, "serial": "right", "cycleCount": 41}],
            "samples": [
                {"kind": "battery", "slot": 1, "timestampMs": 0, "value": {"cellVoltages": [4.0, 3.94], "temperature": 30, "fullCapacity": 5000}},
                {"kind": "battery", "slot": 2, "timestampMs": 0, "value": {"cellVoltages": [4.0, 3.8], "isCellVoltageEstimated": true, "temperature": 33.5}},
            ],
        }))
        .unwrap();
        db.save_flight_details(2, &details).unwrap();
    }

    #[test]
    fn reports_each_battery_and_what_the_flight_ran_on() {
        let (_dir, db) = open();
        add_flights(&db);
        let one = db.flight_health(1).unwrap();
        assert_eq!(one.controller_serial.as_deref(), Some("RC1"));
        assert_eq!(one.aircraft_level, Some(HealthLevel::Ok));
        assert_eq!(one.batteries.len(), 1);
        let solo = &one.batteries[0];
        assert_eq!(
            (solo.serial.as_deref(), solo.cycle_count),
            (Some("SOLO"), Some(12))
        );
        assert_eq!(solo.level, Some(HealthLevel::Ok));
        assert_eq!(solo.figures.max_temperature, Some(31.0));
        assert_eq!(solo.figures.balance.as_ref().unwrap().cells.len(), 2);

        let two = db.flight_health(2).unwrap();
        assert_eq!(two.controller_serial.as_deref(), Some("RC2"));
        assert_eq!(
            two.software.controller_model.as_deref(),
            Some("Synthetic RC")
        );
        assert_eq!(
            two.firmware,
            BTreeMap::from([("aircraft".into(), "1.2".into())])
        );
        assert_eq!(
            (two.aircraft_alerts.len(), two.aircraft_alerts[0].count),
            (1, 2)
        );
        assert_eq!(two.aircraft_level, Some(HealthLevel::Caution));
        assert_eq!(two.battery_alerts[0].level, HealthLevel::Warning);
        let [left, right] = &two.batteries[..] else {
            panic!("two batteries")
        };
        assert_eq!((left.cycle_count, right.cycle_count), (Some(40), Some(41)));
        // Its own samples count, not the telemetry of the whole aircraft.
        let balance = left.figures.balance.as_ref().unwrap();
        assert_eq!((balance.typical_spread_mv, balance.weakest_cell), (60.0, 2));
        // Estimated cells say nothing, but the fault does.
        assert_eq!(right.figures.balance, None);
        assert_eq!(right.figures.max_temperature, Some(33.5));
        assert_eq!((left.findings.len(), right.findings.len()), (1, 1));

        let missing = db.flight_health(3);
        assert!(matches!(missing, Err(DatabaseError::FlightNotFound(3))));
    }

    #[test]
    fn lists_all_flights_newest_first_without_every_cell() {
        let (_dir, db) = open();
        add_flights(&db);
        // More than one batch, and one entered by hand without a battery.
        run(
            &db,
            "INSERT INTO flights (id, file_name, display_name, battery_serial)
             SELECT 100 + i, 'f' || i, 'f', 'b' || i FROM range(45) t(i);
             INSERT INTO flights (id, file_name, display_name) VALUES (99, 'hand', 'hand');",
        );
        let flights = db.fleet_health().unwrap();
        let ids: Vec<_> = flights.iter().map(|f| f.flight_id).collect();
        assert_eq!((&ids[..2], ids.len()), (&[2, 1][..], 48));
        let balance = flights[1].batteries[0].figures.balance.as_ref().unwrap();
        assert_eq!((balance.cell_count, balance.cells.len()), (2, 0));
        assert_eq!(flights[2].batteries[0].level, None);
        assert_eq!(flights[2].aircraft_level, None);
        let by_hand = flights.iter().find(|f| f.flight_id == 99).unwrap();
        assert!(by_hand.batteries.is_empty());
    }

    #[test]
    fn figures_are_kept_until_the_flight_changes() {
        let (dir, db) = open();
        add_flights(&db);
        let temperature = |db: &Database, flight: i64| {
            let health = db.flight_health(flight).unwrap();
            health.batteries[0].figures.max_temperature
        };
        assert_eq!(temperature(&db, 1), Some(31.0));
        run(
            &db,
            "UPDATE telemetry SET battery_temp = 50 WHERE flight_id = 1",
        );
        assert_eq!(temperature(&db, 1), Some(31.0));
        let backup = dir.path().join("test.backup");
        db.export_backup(&backup).unwrap();
        db.save_flight_details(1, &FlightDetails::default())
            .unwrap();
        assert_eq!(temperature(&db, 1), Some(50.0));

        run(&db, "UPDATE battery_health SET figures = '{}'");
        db.import_backup(&backup).unwrap();
        assert_eq!(temperature(&db, 1), Some(50.0));

        let kept = || -> i64 {
            let conn = db.conn.lock().unwrap();
            conn.query_row("SELECT count(*) FROM battery_health", [], |row| row.get(0))
                .unwrap()
        };
        db.fleet_health().unwrap();
        assert_eq!(kept(), 3);
        db.delete_flight(2).unwrap();
        assert_eq!(kept(), 1);
        db.delete_all_flights().unwrap();
        assert_eq!(kept(), 0);
    }

    #[test]
    fn controllers_are_equipment() {
        let (_dir, db) = open();
        add_flights(&db);
        let controllers: Vec<_> = db
            .list_equipment()
            .unwrap()
            .into_iter()
            .filter(|item| item.key.kind == crate::equipment::EquipmentType::Controller)
            .map(|item| (item.key.serial, item.detected_model, item.flight_ids))
            .collect();
        let expected = [
            ("RC1".to_string(), None, vec![1]),
            ("RC2".to_string(), Some("Synthetic RC".to_string()), vec![2]),
        ];
        assert_eq!(controllers, expected);
    }
}
