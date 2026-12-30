//! Dismissed alerts of one profile.

use super::defect_store::flight_hash;
use super::equipment_store::in_transaction;
use super::{Database, DatabaseError};
use crate::alerts::{AlertRecord, AlertTarget, Dismissal, KeptAlert, NewDismissal, RecordKind};
use crate::equipment::{EquipmentKey, EquipmentType};
use chrono::Utc;
use duckdb::{params, Connection};
use std::collections::HashMap;
use std::path::Path;

pub(super) const TABLE: &str = "dismissed_alerts";

/// One row per finding; rows with the same `dismissal_id` belong together.
/// `flight_hash` finds the flight again when its log is imported once more,
/// which gives it a new id.
pub(super) const CREATE_TABLE: &str = "CREATE TABLE IF NOT EXISTS dismissed_alerts (
    dismissal_id   VARCHAR NOT NULL,
    flight_id      BIGINT NOT NULL,
    equipment_type VARCHAR NOT NULL,
    serial         VARCHAR NOT NULL,
    finding        VARCHAR NOT NULL,
    flight_hash    VARCHAR,
    dismissed_at   BIGINT NOT NULL,         -- UTC milliseconds
    title          VARCHAR NOT NULL,
    note           VARCHAR NOT NULL,
    author         VARCHAR NOT NULL,
    PRIMARY KEY (dismissal_id, flight_id, equipment_type, serial, finding)
);
-- The defect or maintenance entry the alert was turned into.
ALTER TABLE dismissed_alerts ADD COLUMN IF NOT EXISTS record_kind VARCHAR;
ALTER TABLE dismissed_alerts ADD COLUMN IF NOT EXISTS record_id VARCHAR;
-- True when the flight keeps showing the alert.
ALTER TABLE dismissed_alerts ADD COLUMN IF NOT EXISTS keep_on_flight BOOLEAN;";

const SELECT: &str = "
SELECT a.dismissal_id, a.dismissed_at, a.title, a.note, a.author,
       coalesce(same.id, again.id), a.equipment_type, a.serial, a.finding,
       a.record_kind, a.record_id, coalesce(a.keep_on_flight, false)
FROM dismissed_alerts a
LEFT JOIN flights same ON same.id = a.flight_id
LEFT JOIN flights again ON again.file_hash = a.flight_hash
ORDER BY a.dismissed_at DESC, a.dismissal_id, a.flight_id, a.equipment_type, a.serial, a.finding";

/// Add a backup's dismissals to the ones that are here.
pub(super) fn restore(conn: &Connection, parquet: &Path) -> Result<(), DatabaseError> {
    conn.execute(
        "INSERT OR IGNORE INTO dismissed_alerts BY NAME SELECT * FROM read_parquet(?)",
        params![parquet.to_string_lossy().as_ref()],
    )?;
    Ok(())
}

fn record_exists(conn: &Connection, record: &AlertRecord) -> Result<bool, DatabaseError> {
    let table = match record.kind {
        RecordKind::Defect => "defects",
        RecordKind::Maintenance => "maintenance_logs",
    };
    let sql = format!("SELECT count(*) > 0 FROM {table} WHERE id::VARCHAR = ?");
    Ok(conn.query_row(&sql, params![record.id], |row| row.get(0))?)
}

fn load(conn: &Connection) -> Result<Vec<Dismissal>, DatabaseError> {
    let mut dismissals: Vec<Dismissal> = Vec::new();
    let mut stmt = conn.prepare(SELECT)?;
    let mut rows = stmt.query([])?;
    while let Some(row) = rows.next()? {
        let kind: String = row.get(6)?;
        let Some(kind) = EquipmentType::from_name(&kind) else {
            continue;
        };
        let target = AlertTarget {
            flight_id: row.get(5)?,
            key: EquipmentKey {
                kind,
                serial: row.get(7)?,
            },
            finding: row.get(8)?,
        };
        let record_kind: Option<String> = row.get(9)?;
        let record_id: Option<String> = row.get(10)?;
        let record = record_kind
            .and_then(|kind| RecordKind::from_name(&kind))
            .zip(record_id)
            .map(|(kind, id)| AlertRecord { kind, id });
        let id: String = row.get(0)?;
        match dismissals.last_mut() {
            Some(last) if last.id == id => last.details.targets.push(target),
            _ => dismissals.push(Dismissal {
                id,
                dismissed_at: row.get(1)?,
                details: NewDismissal {
                    title: row.get(2)?,
                    note: row.get(3)?,
                    author: row.get(4)?,
                    targets: vec![target],
                    record,
                    keep_on_flight: row.get(11)?,
                },
            }),
        }
    }
    Ok(dismissals)
}

/// The alerts each flight keeps, by flight id, latest first.
pub(super) fn kept_by_flight(
    conn: &Connection,
) -> Result<HashMap<i64, Vec<KeptAlert>>, DatabaseError> {
    let mut kept: HashMap<i64, Vec<KeptAlert>> = HashMap::new();
    for Dismissal {
        id,
        dismissed_at,
        details,
    } in load(conn)?
    {
        if !details.keep_on_flight {
            continue;
        }
        for AlertTarget { flight_id, key, .. } in details.targets {
            let Some(flight_id) = flight_id else {
                continue;
            };
            let alerts = kept.entry(flight_id).or_default();
            match alerts.last_mut() {
                Some(last) if last.id == id => {
                    if !last.items.contains(&key) {
                        last.items.push(key);
                    }
                }
                _ => alerts.push(KeptAlert {
                    id: id.clone(),
                    title: details.title.clone(),
                    note: details.note.clone(),
                    author: details.author.clone(),
                    kept_at: dismissed_at,
                    items: vec![key],
                }),
            }
        }
    }
    Ok(kept)
}

impl Database {
    /// Latest first.
    pub fn list_dismissals(&self) -> Result<Vec<Dismissal>, DatabaseError> {
        load(&self.conn.lock().unwrap())
    }

    pub fn dismiss_alert(&self, new: &NewDismissal) -> Result<Dismissal, DatabaseError> {
        let details = new.validated().map_err(DatabaseError::InvalidDismissal)?;
        let conn = self.conn.lock().unwrap();
        let record = details.record.as_ref();
        if let Some(record) = record {
            if !record_exists(&conn, record)? {
                return Err(DatabaseError::InvalidDismissal(
                    "the defect or maintenance entry is gone",
                ));
            }
        }
        let id = uuid::Uuid::new_v4().to_string();
        let dismissed_at = Utc::now().timestamp_millis();
        in_transaction(&conn, || {
            for target in &details.targets {
                let hash = flight_hash(&conn, target.flight_id)?;
                conn.execute(
                    "INSERT OR IGNORE INTO dismissed_alerts
                         (dismissal_id, flight_id, equipment_type, serial, finding, flight_hash,
                          dismissed_at, title, note, author, record_kind, record_id,
                          keep_on_flight)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    params![
                        id,
                        target.flight_id,
                        target.key.kind.as_str(),
                        target.key.serial,
                        target.finding,
                        hash,
                        dismissed_at,
                        details.title,
                        details.note,
                        details.author,
                        record.map(|record| record.kind.as_str()),
                        record.map(|record| &record.id),
                        details.keep_on_flight
                    ],
                )?;
            }
            Ok(())
        })?;
        Ok(Dismissal {
            id,
            dismissed_at,
            details,
        })
    }

    /// Undo a dismissal, so that its alert counts again.
    pub fn undo_dismissal(&self, id: &str) -> Result<(), DatabaseError> {
        let conn = self.conn.lock().unwrap();
        match conn.execute(
            "DELETE FROM dismissed_alerts WHERE dismissal_id = ?",
            params![id],
        )? {
            0 => Err(DatabaseError::DismissalNotFound),
            _ => Ok(()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    fn open() -> (tempfile::TempDir, Database) {
        let dir = tempfile::tempdir().unwrap();
        let db = Database::new(dir.path().to_path_buf(), "default").unwrap();
        (dir, db)
    }

    fn add_flight(db: &Database, id: i64, hash: &str) {
        let sql =
            "INSERT INTO flights (id, file_name, display_name, file_hash) VALUES (?, 'f', 'f', ?)";
        let conn = db.conn.lock().unwrap();
        conn.execute(sql, params![id, hash]).unwrap();
    }

    fn target(flight: i64) -> Value {
        json!({"flightId": flight, "type": "aircraft", "serial": " air1 ", "finding": "code:5"})
    }

    fn dismissal(changes: Value) -> NewDismissal {
        let mut body = json!({
            "title": " Landing area ", "note": " Grass ", "author": " A.  Pilot ",
            "targets": [target(1)],
        });
        for (key, value) in changes.as_object().unwrap() {
            body[key] = value.clone();
        }
        serde_json::from_value(body).unwrap()
    }

    #[test]
    fn an_alert_can_be_dismissed_for_several_flights_and_brought_back() {
        let (_dir, db) = open();
        add_flight(&db, 1, "h1");
        add_flight(&db, 2, "h2");
        // The same finding twice counts once.
        let both = dismissal(json!({"targets": [target(1), target(2), target(2)]}));
        let saved = db.dismiss_alert(&both).unwrap();
        let listed = db.list_dismissals().unwrap();
        assert_eq!((listed.len(), &listed[0].id), (1, &saved.id));
        let details = &listed[0].details;
        assert_eq!(
            (&*details.title, &*details.note, &*details.author),
            ("Landing area", "Grass", "A. Pilot")
        );
        let flights: Vec<_> = details.targets.iter().map(|t| t.flight_id).collect();
        assert_eq!(flights, [Some(1), Some(2)]);
        assert_eq!(details.targets[0].key.serial, "AIR1");

        db.undo_dismissal(&saved.id).unwrap();
        assert!(db.list_dismissals().unwrap().is_empty());
        assert!(matches!(
            db.undo_dismissal(&saved.id),
            Err(DatabaseError::DismissalNotFound)
        ));
    }

    #[test]
    fn entries_are_checked() {
        let (_dir, db) = open();
        add_flight(&db, 1, "h1");
        let mut no_flight = target(1);
        no_flight["flightId"] = Value::Null;
        let mut no_finding = target(1);
        no_finding["finding"] = " ".into();
        for bad in [
            json!({"title": " "}),
            json!({"note": "é".repeat(2_001)}),
            json!({"author": "é".repeat(201)}),
            json!({"targets": []}),
            json!({"targets": vec![target(1); 201]}),
            json!({"targets": [no_flight]}),
            json!({"targets": [no_finding]}),
        ] {
            assert!(matches!(
                db.dismiss_alert(&dismissal(bad)),
                Err(DatabaseError::InvalidDismissal(_))
            ));
        }
        // Nothing is kept when one of the flights is unknown.
        assert!(matches!(
            db.dismiss_alert(&dismissal(json!({"targets": [target(1), target(9)]}))),
            Err(DatabaseError::FlightNotFound(9))
        ));
        assert!(db.list_dismissals().unwrap().is_empty());
    }

    #[test]
    fn an_alert_can_lead_to_a_defect_or_maintenance() {
        let (_dir, db) = open();
        add_flight(&db, 1, "h1");
        let conn = db.conn.lock().unwrap();
        conn.execute_batch(
            "INSERT INTO defects VALUES ('d1', 'aircraft', 'AIR1', 'Compass', '2026-01-05', 1, 'h1');
             INSERT INTO maintenance_logs (id, equipment_type, serials, maintenance_date, reset_at, recorded_at)
             VALUES ('00000000-0000-0000-0000-000000000001', 'aircraft', ['AIR1'], '2026-01-05', 1, 1);",
        )
        .unwrap();
        drop(conn);
        let entries = [
            json!({"kind": "defect", "id": "d1"}),
            json!({"kind": "maintenance", "id": "00000000-0000-0000-0000-000000000001"}),
        ];
        for entry in entries {
            let new = dismissal(json!({"record": entry}));
            let saved = db.dismiss_alert(&new).unwrap();
            assert_eq!(serde_json::to_value(&saved).unwrap()["record"], entry);
            assert_eq!(db.list_dismissals().unwrap()[0].details.record, new.record);
            db.undo_dismissal(&saved.id).unwrap();
        }
        let gone = dismissal(json!({"record": {"kind": "defect", "id": "d2"}}));
        assert!(matches!(
            db.dismiss_alert(&gone),
            Err(DatabaseError::InvalidDismissal(_))
        ));
    }

    #[test]
    fn flights_keep_an_alert_until_it_is_undone() {
        let (dir, db) = open();
        for (id, hash) in [(1, "h1"), (2, "h2"), (3, "h3")] {
            add_flight(&db, id, hash);
        }
        // As the flight itself and the list show it.
        let shown = |db: &Database, flight: i64| {
            let one = db.get_flight_by_id(flight).unwrap().kept_alerts;
            let listed = db.get_all_flights().unwrap();
            let listed = listed.into_iter().find(|f| f.id == flight).unwrap();
            assert_eq!(listed.kept_alerts, one);
            json!(one)
        };
        let mut battery = target(1);
        battery["type"] = "battery".into();
        let mut second = target(1);
        second["finding"] = "code:6".into();
        db.dismiss_alert(&dismissal(json!({"targets": [target(3)]})))
            .unwrap();
        let kept = db
            .dismiss_alert(&dismissal(json!({
                "keepOnFlight": true, "targets": [target(1), second, battery, target(2)],
            })))
            .unwrap();
        assert!(kept.details.keep_on_flight);
        let mark = |items: Value| {
            json!([{
                "id": kept.id, "title": "Landing area", "note": "Grass", "author": "A. Pilot",
                "keptAt": kept.dismissed_at, "items": items,
            }])
        };
        let aircraft = json!({"type": "aircraft", "serial": "AIR1"});
        let both = mark(json!([aircraft, {"type": "battery", "serial": "AIR1"}]));
        assert_eq!(shown(&db, 1), both);
        assert_eq!(shown(&db, 2), mark(json!([aircraft])));
        assert_eq!(shown(&db, 3), json!([]));

        // It returns with the log and with a backup.
        let backup = dir.path().join("test.backup");
        db.export_backup(&backup).unwrap();
        db.delete_flight(1).unwrap();
        add_flight(&db, 7, "h1");
        assert_eq!(shown(&db, 7), both);
        let (_other_dir, other) = open();
        other.import_backup(&backup).unwrap();
        assert_eq!(shown(&other, 1), both);

        db.undo_dismissal(&kept.id).unwrap();
        for flight in [2, 7] {
            assert_eq!(shown(&db, flight), json!([]));
        }
    }

    #[test]
    fn a_table_from_4_37_0_gets_the_new_columns() {
        let (_dir, db) = open();
        let conn = db.conn.lock().unwrap();
        conn.execute_batch(
            "DROP TABLE dismissed_alerts;
             CREATE TABLE dismissed_alerts (dismissal_id VARCHAR NOT NULL, flight_id BIGINT NOT NULL,
                 equipment_type VARCHAR NOT NULL, serial VARCHAR NOT NULL, finding VARCHAR NOT NULL,
                 flight_hash VARCHAR, dismissed_at BIGINT NOT NULL, title VARCHAR NOT NULL,
                 note VARCHAR NOT NULL, author VARCHAR NOT NULL,
                 PRIMARY KEY (dismissal_id, flight_id, equipment_type, serial, finding));
             INSERT INTO dismissed_alerts VALUES ('a', 1, 'aircraft', 'AIR1', 'code:5', NULL, 1, 'T', '', '');",
        )
        .unwrap();
        for _ in 0..2 {
            conn.execute_batch(CREATE_TABLE).unwrap();
        }
        drop(conn);
        let listed = db.list_dismissals().unwrap();
        assert_eq!((listed.len(), &listed[0].details.record), (1, &None));
        assert!(!listed[0].details.keep_on_flight);
    }

    #[test]
    fn dismissals_follow_the_flight_and_are_in_backups() {
        let (dir, db) = open();
        add_flight(&db, 1, "h1");
        db.dismiss_alert(&dismissal(json!({}))).unwrap();
        let backup = dir.path().join("test.backup");
        db.export_backup(&backup).unwrap();

        db.delete_flight(1).unwrap();
        let flight = |db: &Database| db.list_dismissals().unwrap()[0].details.targets[0].flight_id;
        assert_eq!(flight(&db), None);
        add_flight(&db, 7, "h1");
        assert_eq!(flight(&db), Some(7));

        let (_other_dir, other) = open();
        for _ in 0..2 {
            other.import_backup(&backup).unwrap();
            let listed = other.list_dismissals().unwrap();
            assert_eq!((listed.len(), flight(&other)), (1, Some(1)));
        }
    }
}
