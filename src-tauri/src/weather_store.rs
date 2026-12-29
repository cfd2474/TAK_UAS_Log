//! The airport weather report kept with each flight.

use super::{Database, DatabaseError};
use crate::metar::{Metar, Place};
use chrono::{DateTime, Duration, Utc};
use duckdb::{params, Connection, OptionalExt};
use serde::Serialize;
use std::path::Path;

/// A flight without a row was not looked up yet. `next_try` is empty once the
/// matter is settled, with a report or without one.
pub(super) const CREATE_TABLE: &str = "CREATE TABLE IF NOT EXISTS flight_weather (
    flight_id BIGINT PRIMARY KEY,
    metar     VARCHAR,                    -- JSON
    attempts  INTEGER NOT NULL,           -- failed in a row
    next_try  BIGINT                      -- UTC milliseconds
);";

const FIRST_RETRY: Duration = Duration::minutes(5);
const LONGEST_RETRY: Duration = Duration::hours(6);

/// Somewhere and sometime to look up the weather for. (0, 0) means the log had no position.
const CAN_LOOK_UP: &str = "f.start_time IS NOT NULL AND f.home_lat BETWEEN -90 AND 90
    AND f.home_lon BETWEEN -180 AND 180 AND NOT (f.home_lat = 0 AND f.home_lon = 0)";

/// A flight whose weather should be looked up now.
#[derive(Clone, Debug, PartialEq)]
pub struct WeatherTask {
    pub flight_id: i64,
    pub takeoff: DateTime<Utc>,
    pub place: Place,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum FlightWeather {
    Found {
        metar: Box<Metar>,
    },
    /// Not looked up yet, or the weather service did not answer.
    Pending,
    /// No station near enough reported, or the flight has no time or place.
    None,
}

/// Forget the weather of a deleted flight, or of all flights.
pub(super) fn forget(conn: &Connection, flight_id: Option<i64>) -> Result<(), DatabaseError> {
    conn.execute(
        "DELETE FROM flight_weather WHERE ? IS NULL OR flight_id = ?",
        params![flight_id, flight_id],
    )?;
    Ok(())
}

/// Take over the reports of a backup. What it could not find is looked up again.
pub(super) fn restore(conn: &Connection, file: &Path) -> Result<(), DatabaseError> {
    conn.execute(
        "INSERT OR REPLACE INTO flight_weather BY NAME
         SELECT * FROM read_parquet(?) WHERE metar IS NOT NULL",
        params![file.to_string_lossy().as_ref()],
    )?;
    Ok(())
}

impl Database {
    /// The latest flight that is due and took off in the given span.
    pub fn next_weather_task(
        &self,
        from: Option<DateTime<Utc>>,
        until: DateTime<Utc>,
        now: DateTime<Utc>,
    ) -> Result<Option<WeatherTask>, DatabaseError> {
        let conn = self.conn.lock().unwrap();
        let sql = format!(
            "SELECT f.id, epoch_ms(f.start_time), f.home_lat, f.home_lon
             FROM flights f LEFT JOIN flight_weather w ON w.flight_id = f.id
             WHERE {CAN_LOOK_UP}
               AND epoch_ms(f.start_time) >= ? AND epoch_ms(f.start_time) < ?
               AND (w.flight_id IS NULL OR w.next_try <= ?)
             ORDER BY f.start_time DESC, f.id LIMIT 1"
        );
        let from = from.map_or(i64::MIN, |time| time.timestamp_millis());
        let found = conn
            .query_row(
                &sql,
                params![from, until.timestamp_millis(), now.timestamp_millis()],
                |row| {
                    let takeoff: i64 = row.get(1)?;
                    let place = Place {
                        lat: row.get(2)?,
                        lon: row.get(3)?,
                    };
                    Ok((row.get(0)?, takeoff, place))
                },
            )
            .optional()?;
        Ok(found.and_then(|(flight_id, takeoff, place)| {
            Some(WeatherTask {
                flight_id,
                takeoff: DateTime::from_timestamp_millis(takeoff)?,
                place,
            })
        }))
    }

    /// Keep what was found. A report that is already there is only replaced by
    /// another one. With `look_again`, a better one may still be issued.
    pub fn save_flight_weather(
        &self,
        flight_id: i64,
        metar: Option<&Metar>,
        look_again: Option<DateTime<Utc>>,
    ) -> Result<(), DatabaseError> {
        let json = metar.map(serde_json::to_string).transpose();
        let json = json.map_err(|e| DatabaseError::Worker(e.to_string()))?;
        // The flight may have been deleted in the meantime.
        self.conn.lock().unwrap().execute(
            "INSERT INTO flight_weather (flight_id, metar, attempts, next_try)
             SELECT id, ?, 0, ? FROM flights WHERE id = ?
             ON CONFLICT (flight_id) DO UPDATE SET
                 metar = coalesce(excluded.metar, flight_weather.metar),
                 attempts = 0, next_try = excluded.next_try",
            params![
                json,
                look_again.map(|time| time.timestamp_millis()),
                flight_id
            ],
        )?;
        Ok(())
    }

    /// The weather service failed; wait longer each time.
    pub fn postpone_flight_weather(
        &self,
        flight_id: i64,
        now: DateTime<Utc>,
    ) -> Result<(), DatabaseError> {
        let conn = self.conn.lock().unwrap();
        let attempts: i32 = conn
            .query_row(
                "SELECT attempts FROM flight_weather WHERE flight_id = ?",
                params![flight_id],
                |row| row.get(0),
            )
            .optional()?
            .unwrap_or(0);
        let wait = (FIRST_RETRY * (1 << attempts.clamp(0, 10))).min(LONGEST_RETRY);
        conn.execute(
            "INSERT INTO flight_weather (flight_id, metar, attempts, next_try)
             SELECT id, NULL, ?, ? FROM flights WHERE id = ?
             ON CONFLICT (flight_id) DO UPDATE SET
                 attempts = excluded.attempts, next_try = excluded.next_try",
            params![attempts + 1, (now + wait).timestamp_millis(), flight_id],
        )?;
        Ok(())
    }

    pub fn flight_weather(&self, flight_id: i64) -> Result<FlightWeather, DatabaseError> {
        let conn = self.conn.lock().unwrap();
        let sql = format!(
            "SELECT w.metar, w.flight_id IS NOT NULL AND w.next_try IS NULL,
                    coalesce({CAN_LOOK_UP}, false)
             FROM flights f LEFT JOIN flight_weather w ON w.flight_id = f.id WHERE f.id = ?"
        );
        let (json, settled, can_look_up): (Option<String>, bool, bool) = conn
            .query_row(&sql, params![flight_id], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?))
            })
            .optional()?
            .ok_or(DatabaseError::FlightNotFound(flight_id))?;
        if let Some(metar) = json.and_then(|json| serde_json::from_str(&json).ok()) {
            return Ok(FlightWeather::Found { metar });
        }
        Ok(if settled || !can_look_up {
            FlightWeather::None
        } else {
            FlightWeather::Pending
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(text: &str) -> DateTime<Utc> {
        text.parse().unwrap()
    }

    fn open(dir: &Path) -> Database {
        let db = Database::new(dir.to_path_buf(), "default").unwrap();
        db.conn
            .lock()
            .unwrap()
            .execute_batch(
                "INSERT INTO flights (id, file_name, display_name, start_time, home_lat, home_lon) VALUES
                 (1, 'a', 'a', '2026-01-05T10:00:00Z', 40.5, -105.25),
                 (2, 'b', 'b', '2026-01-06T10:00:00+02:00', 40.5, -105.25),
                 (3, 'c', 'c', '2026-01-07T10:00:00Z', 0, 0),
                 (4, 'd', 'd', '2026-01-07T10:00:00Z', NULL, NULL),
                 (5, 'e', 'e', NULL, 40.5, -105.25)",
            )
            .unwrap();
        db
    }

    fn metar(station: &str) -> Metar {
        serde_json::from_value(serde_json::json!({
            "station": station, "name": "", "distanceM": 5.0, "observedAt": "2026-01-05T10:00:00Z",
            "raw": "METAR", "windVariable": false, "visibilityOrMore": false, "clouds": [],
        }))
        .unwrap()
    }

    #[test]
    fn flights_are_looked_up_once_newest_first() {
        let dir = tempfile::tempdir().unwrap();
        let db = open(dir.path());
        let now = at("2026-01-08T00:00:00Z");
        let next = |now| db.next_weather_task(None, now, now).unwrap();

        let task = next(now).unwrap();
        assert_eq!(
            (task.flight_id, task.takeoff),
            (2, at("2026-01-06T08:00:00Z"))
        );
        assert_eq!((task.place.lat, task.place.lon), (40.5, -105.25));
        assert_eq!(db.flight_weather(2).unwrap(), FlightWeather::Pending);
        // Not a flight of the span.
        let start = Some(at("2026-01-07T00:00:00Z"));
        assert_eq!(db.next_weather_task(start, now, now).unwrap(), None);

        db.save_flight_weather(2, None, None).unwrap();
        assert_eq!(db.flight_weather(2).unwrap(), FlightWeather::None);
        assert_eq!(next(now).unwrap().flight_id, 1);

        // A first report, until a better one can be out.
        let later = now + Duration::hours(1);
        db.save_flight_weather(1, Some(&metar("AAAA")), Some(later))
            .unwrap();
        assert_eq!(next(now), None);
        assert_eq!(next(later).unwrap().flight_id, 1);
        // Finding nothing later does not lose it.
        db.save_flight_weather(1, None, None).unwrap();
        let found = FlightWeather::Found {
            metar: Box::new(metar("AAAA")),
        };
        assert_eq!(db.flight_weather(1).unwrap(), found);
        assert_eq!(next(later), None);

        for id in [3, 4, 5] {
            assert_eq!(db.flight_weather(id).unwrap(), FlightWeather::None);
        }
        assert!(matches!(
            db.flight_weather(9),
            Err(DatabaseError::FlightNotFound(9))
        ));
        // Deleted while it was looked up.
        db.save_flight_weather(9, Some(&metar("AAAA")), None)
            .unwrap();
        db.postpone_flight_weather(9, now).unwrap();
        db.delete_flight(1).unwrap();
        let rows: i64 = db
            .conn
            .lock()
            .unwrap()
            .query_row("SELECT count(*) FROM flight_weather", [], |row| row.get(0))
            .unwrap();
        assert_eq!(rows, 1);
    }

    #[test]
    fn failures_wait_longer_each_time() {
        let dir = tempfile::tempdir().unwrap();
        let db = open(dir.path());
        let mut now = at("2026-01-06T09:00:00Z");
        let until = now;
        db.save_flight_weather(1, None, None).unwrap();
        for minutes in [5, 10, 20, 40, 80, 160, 320, 360, 360, 360, 360, 360, 360] {
            db.postpone_flight_weather(2, now).unwrap();
            assert_eq!(db.flight_weather(2).unwrap(), FlightWeather::Pending);
            let due = now + Duration::minutes(minutes);
            let early = due - Duration::seconds(1);
            assert_eq!(db.next_weather_task(None, until, early).unwrap(), None);
            assert!(db.next_weather_task(None, until, due).unwrap().is_some());
            now = due;
        }
    }

    #[test]
    fn backups_contain_the_reports() {
        let (dir, other) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let file = dir.path().join("backup.db.backup");
        let db = open(dir.path());
        db.save_flight_weather(1, Some(&metar("AAAA")), None)
            .unwrap();
        db.save_flight_weather(2, None, None).unwrap();
        db.export_backup(&file).unwrap();

        let restored = Database::new(other.path().to_path_buf(), "default").unwrap();
        restored.import_backup(&file).unwrap();
        assert_eq!(
            restored.flight_weather(1).unwrap(),
            db.flight_weather(1).unwrap()
        );
        assert_eq!(restored.flight_weather(2).unwrap(), FlightWeather::Pending);
    }
}
