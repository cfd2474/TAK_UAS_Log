//! Fetches airport weather reports: recent ones from the US National Weather
//! Service, older ones from the archive of Iowa State University. Both are
//! public and need no key. They learn a rough area and a time, nothing else.

use crate::metar::{self, Metar, Place, Station, ARCHIVE_COLUMNS, WINDOW};
use chrono::{DateTime, Utc};
use serde_json::Value;
use std::time::Duration;

/// More would only add stations that are farther away.
const ARCHIVE_STATIONS: usize = 4;
/// Some connections to the archive go nowhere while the next one works, so
/// give up on one early and try another, but do not insist.
const CONNECT_TIMEOUT: Duration = Duration::from_secs(4);
const CONNECT_ATTEMPTS: u32 = 3;
const BETWEEN_ATTEMPTS: Duration = Duration::from_secs(4);

pub struct MetarClient {
    http: reqwest::Client,
    service: String,
    archive: String,
}

/// The whole cause, but not the address, which would put the area into the log.
fn plain(error: reqwest::Error) -> String {
    let error = error.without_url();
    let mut text = error.to_string();
    let mut cause = std::error::Error::source(&error);
    while let Some(error) = cause {
        text = format!("{text}: {error}");
        cause = error.source();
    }
    text
}

impl MetarClient {
    pub fn new() -> Result<Self, String> {
        Self::at(
            "https://aviationweather.gov/api/data",
            "https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py",
        )
    }

    pub(crate) fn at(service: &str, archive: &str) -> Result<Self, String> {
        let http = reqwest::Client::builder()
            .user_agent("flight-log-server")
            .connect_timeout(CONNECT_TIMEOUT)
            .timeout(Duration::from_secs(40))
            .build()
            .map_err(|e| e.to_string())?;
        Ok(Self {
            http,
            service: service.into(),
            archive: archive.into(),
        })
    }

    async fn get(&self, url: &str, query: &[(&str, String)]) -> Result<String, String> {
        let mut attempt = 1;
        let response = loop {
            match self.http.get(url).query(query).send().await {
                Err(e) if e.is_connect() && attempt < CONNECT_ATTEMPTS => {
                    attempt += 1;
                    tokio::time::sleep(BETWEEN_ATTEMPTS).await;
                }
                result => break result.map_err(plain)?,
            }
        };
        let response = response.error_for_status().map_err(plain)?;
        response.text().await.map_err(plain)
    }

    async fn list(&self, kind: &str, query: &[(&str, String)]) -> Result<Vec<Value>, String> {
        let text = self.get(&format!("{}/{kind}", self.service), query).await?;
        // "Nothing found" comes without a body.
        if text.trim().is_empty() {
            return Ok(Vec::new());
        }
        serde_json::from_str(&text).map_err(|e| format!("unexpected answer: {e}"))
    }

    /// For takeoffs in the last 30 days. None when no station is near enough.
    pub async fn recent(
        &self,
        place: Place,
        takeoff: DateTime<Utc>,
        now: DateTime<Utc>,
    ) -> Result<Option<Metar>, String> {
        // The service fails when asked for the future.
        let until = (takeoff + WINDOW).min(now);
        let query = [
            ("bbox", place.rough_box()),
            ("format", "json".into()),
            ("date", until.format("%Y%m%d_%H%M").to_string()),
            // Counted back from the date.
            ("hours", (2 * WINDOW.num_hours()).to_string()),
        ];
        let list = self.list("metar", &query).await?;
        Ok(metar::best(metar::from_service(&list, place), takeoff))
    }

    /// For any earlier takeoff.
    pub async fn archived(
        &self,
        place: Place,
        takeoff: DateTime<Utc>,
    ) -> Result<Option<Metar>, String> {
        let query = [("bbox", place.rough_box()), ("format", "json".into())];
        let list = self.list("stationinfo", &query).await?;
        let mut stations = metar::stations(&list, place);
        stations.truncate(ARCHIVE_STATIONS);
        if stations.is_empty() {
            return Ok(None);
        }
        let time = |time: DateTime<Utc>| time.format("%Y-%m-%dT%H:%MZ").to_string();
        let mut query: Vec<(&str, String)> = vec![
            ("data", ARCHIVE_COLUMNS.into()),
            ("sts", time(takeoff - WINDOW)),
            // The end itself is not included.
            ("ets", time(takeoff + WINDOW + chrono::Duration::minutes(1))),
            ("tz", "UTC".into()),
            ("format", "onlycomma".into()),
            ("missing", "empty".into()),
            // Regular and special reports.
            ("report_type", "3".into()),
            ("report_type", "4".into()),
        ];
        let ids = stations.iter().map(Station::archive_id);
        query.extend(ids.map(|id| ("station", id.to_string())));
        let csv = self.get(&self.archive, &query).await?;
        let reports = metar::from_archive(&csv, &stations).ok_or("unexpected answer")?;
        Ok(metar::best(reports, takeoff))
    }
}
