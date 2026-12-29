//! What users record about a flight in a table of its own, one JSON value per
//! flight. `flight_hash` finds the flight again when its log is imported once
//! more, which gives it a new id. A flight without a value has no row.

use super::equipment_store::in_transaction;
use super::DatabaseError;
use duckdb::{params, Connection, OptionalExt};
use serde::{de::DeserializeOwned, Serialize};
use std::collections::HashMap;
use std::path::Path;

pub(super) struct FlightRecords {
    pub table: &'static str,
    pub column: &'static str,
}

impl FlightRecords {
    pub fn create_table(&self, conn: &Connection) -> Result<(), DatabaseError> {
        let Self { table, column } = self;
        conn.execute_batch(&format!(
            "CREATE TABLE IF NOT EXISTS {table} (
                flight_id   BIGINT PRIMARY KEY,
                flight_hash VARCHAR,
                {column}    VARCHAR NOT NULL
            )"
        ))?;
        Ok(())
    }

    /// The values of flights that exist, by flight id. Unreadable ones, such as
    /// those of a newer version, are left out.
    pub fn load<T: DeserializeOwned>(
        &self,
        conn: &Connection,
    ) -> Result<HashMap<i64, T>, DatabaseError> {
        let Self { table, column } = self;
        let mut stmt = conn.prepare(&format!(
            "SELECT coalesce(same.id, again.id) AS flight, r.{column} FROM {table} r
             LEFT JOIN flights same ON same.id = r.flight_id
             LEFT JOIN flights again ON again.file_hash = r.flight_hash
             WHERE flight IS NOT NULL"
        ))?;
        let rows = stmt.query_map([], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?))
        })?;
        let mut values = HashMap::new();
        for row in rows {
            let (flight, json) = row?;
            if let Ok(value) = serde_json::from_str(&json) {
                values.insert(flight, value);
            }
        }
        Ok(values)
    }

    /// Replace the value of a flight, or remove it.
    pub fn save<T: Serialize>(
        &self,
        conn: &Connection,
        flight_id: i64,
        value: Option<&T>,
    ) -> Result<(), DatabaseError> {
        let Self { table, column } = self;
        let hash: Option<String> = conn
            .query_row(
                "SELECT file_hash FROM flights WHERE id = ?",
                params![flight_id],
                |row| row.get(0),
            )
            .optional()?
            .ok_or(DatabaseError::FlightNotFound(flight_id))?;
        let json = value.map(serde_json::to_string).transpose();
        let json = json.map_err(|e| DatabaseError::Worker(e.to_string()))?;
        in_transaction(conn, || {
            conn.execute(
                &format!("DELETE FROM {table} WHERE flight_id = ? OR flight_hash = ?"),
                params![flight_id, hash],
            )?;
            if let Some(json) = json {
                conn.execute(
                    &format!(
                        "INSERT INTO {table} (flight_id, flight_hash, {column}) VALUES (?, ?, ?)"
                    ),
                    params![flight_id, hash, json],
                )?;
            }
            Ok(())
        })
    }

    /// Forget the value of a deleted flight, or of all flights, unless its log
    /// can be imported again.
    pub fn forget(&self, conn: &Connection, flight_id: Option<i64>) -> Result<(), DatabaseError> {
        conn.execute(
            &format!(
                "DELETE FROM {} WHERE flight_hash IS NULL AND (? IS NULL OR flight_id = ?)",
                self.table
            ),
            params![flight_id, flight_id],
        )?;
        Ok(())
    }

    /// Take over the values of a backup, after its flights.
    pub fn restore(&self, conn: &Connection, file: &Path) -> Result<(), DatabaseError> {
        let table = self.table;
        let file = file.to_string_lossy();
        in_transaction(conn, || {
            conn.execute(
                &format!(
                    "DELETE FROM {table}
                     WHERE flight_id IN (SELECT flight_id FROM read_parquet(?))
                        OR flight_hash IN (SELECT flight_hash FROM read_parquet(?)
                                           WHERE flight_hash IS NOT NULL)"
                ),
                params![file.as_ref(), file.as_ref()],
            )?;
            conn.execute(
                &format!("INSERT INTO {table} BY NAME SELECT * FROM read_parquet(?)"),
                params![file.as_ref()],
            )?;
            Ok(())
        })
    }
}
