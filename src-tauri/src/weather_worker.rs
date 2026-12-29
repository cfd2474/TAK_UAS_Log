//! Adds the airport weather report to every flight in the background, so an
//! upload never waits for it. New flights come first, older ones follow slowly.

use crate::database::{Database, DatabaseError, WeatherTask};
use crate::metar::WINDOW;
use crate::metar_client::MetarClient;
use crate::server::WebAppState;
use chrono::{DateTime, Utc};
use std::sync::{Arc, Weak};
use std::time::Duration;

/// The weather service keeps 30 days; older flights need the archive.
const SERVICE_DAYS: i64 = 29;
/// Stations take a while to send a report that was due just before the window ends.
const REPORT_DELAY: chrono::Duration = chrono::Duration::minutes(15);
const BETWEEN_REQUESTS: Duration = Duration::from_secs(2);
/// How often to look for new flights. Also the pause between requests to the
/// archive, which turns away clients that ask more often.
const IDLE: Duration = Duration::from_secs(30);
const PAUSE_AFTER_FAILURE: chrono::Duration = chrono::Duration::minutes(5);

#[derive(Clone, Copy)]
enum Source {
    Service,
    Archive,
}

struct Worker {
    client: MetarClient,
    /// When each source may be asked again.
    service_from: DateTime<Utc>,
    archive_from: DateTime<Utc>,
}

pub fn start(state: WebAppState) {
    let client = match MetarClient::new() {
        Ok(client) => client,
        Err(e) => return log::error!("Flight weather is off: {}", e),
    };
    let mut worker = Worker::new(client);
    tokio::spawn(async move {
        loop {
            let wait = worker.step(&state.open_databases(), Utc::now()).await;
            tokio::time::sleep(wait).await;
        }
    });
}

impl Worker {
    fn new(client: MetarClient) -> Self {
        Self {
            client,
            service_from: DateTime::<Utc>::MIN_UTC,
            archive_from: DateTime::<Utc>::MIN_UTC,
        }
    }

    /// Look up at most one flight. Returns how long to wait before the next one.
    async fn step(&mut self, databases: &[Weak<Database>], now: DateTime<Utc>) -> Duration {
        let border = now - chrono::Duration::days(SERVICE_DAYS);
        for (source, from, until, ready, wait) in [
            (
                Source::Service,
                Some(border),
                now,
                self.service_from,
                BETWEEN_REQUESTS,
            ),
            (Source::Archive, None, border, self.archive_from, IDLE),
        ] {
            if now < ready {
                continue;
            }
            for database in databases {
                match next_task(database, from, until, now).await {
                    Ok(Some(task)) => {
                        self.look_up(source, database, task, now).await;
                        return wait;
                    }
                    Ok(None) => {}
                    Err(e) => log::warn!("Could not look for flights without weather: {}", e),
                }
            }
        }
        IDLE
    }

    async fn look_up(
        &mut self,
        source: Source,
        database: &Weak<Database>,
        task: WeatherTask,
        now: DateTime<Utc>,
    ) {
        let WeatherTask {
            flight_id,
            takeoff,
            place,
        } = task;
        let result = match source {
            Source::Service => self.client.recent(place, takeoff, now).await,
            Source::Archive => self.client.archived(place, takeoff).await,
        };
        // The profile may have been closed or deleted in the meantime.
        let Some(db) = database.upgrade() else {
            return;
        };
        let saved = match result {
            Ok(metar) => {
                // Until then, a report closer to takeoff can still come in.
                let complete = takeoff + WINDOW + REPORT_DELAY;
                let look_again = (now < complete).then_some(complete);
                db.run_blocking(move |db| {
                    db.save_flight_weather(flight_id, metar.as_ref(), look_again)
                })
                .await
            }
            Err(e) => {
                log::warn!("No weather report for flight {} yet: {}", flight_id, e);
                let ready = now + PAUSE_AFTER_FAILURE;
                match source {
                    Source::Service => self.service_from = ready,
                    Source::Archive => self.archive_from = ready,
                }
                db.run_blocking(move |db| db.postpone_flight_weather(flight_id, now))
                    .await
            }
        };
        if let Err(e) = saved {
            log::warn!("Could not save the weather of flight {}: {}", flight_id, e);
        }
    }
}

async fn next_task(
    database: &Weak<Database>,
    from: Option<DateTime<Utc>>,
    until: DateTime<Utc>,
    now: DateTime<Utc>,
) -> Result<Option<WeatherTask>, DatabaseError> {
    let db: Arc<Database> = match database.upgrade() {
        Some(db) => db,
        None => return Ok(None),
    };
    db.run_blocking(move |db| db.next_weather_task(from, until, now))
        .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::database::FlightWeather;
    use axum::{extract::RawQuery, http::StatusCode, routing::get, Router};
    use serde_json::json;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Mutex;

    #[derive(Default)]
    struct Weather {
        down: AtomicBool,
        asked: Mutex<Vec<String>>,
    }

    /// Stands in for both weather services.
    async fn serve(weather: Arc<Weather>) -> MetarClient {
        let answer = |path: &'static str, body: String| {
            let weather = weather.clone();
            get(move |RawQuery(query): RawQuery| async move {
                let query = query.unwrap_or_default();
                weather
                    .asked
                    .lock()
                    .unwrap()
                    .push(format!("{path}?{query}"));
                if weather.down.load(Ordering::Relaxed) {
                    return Err(StatusCode::SERVICE_UNAVAILABLE);
                }
                Ok::<_, StatusCode>(body)
            })
        };
        let takeoff: DateTime<Utc> = "2026-12-20T18:00:00Z".parse().unwrap();
        let metar = json!([{
            "icaoId": "KAAA", "lat": 40.1, "lon": -105.0, "obsTime": takeoff.timestamp() - 300,
            "rawOb": "METAR KAAA 201755Z 10SM CLR", "visib": "10+",
        }]);
        let stations = json!([{"icaoId": "KAAA", "site": "A", "lat": 40.1, "lon": -105.0}]);
        let csv = "station,valid,vsby,metar\nAAA,2024-05-01 11:50,10.00,KAAA 011150Z 10SM CLR\n";
        let router = Router::new()
            .route("/metar", answer("metar", metar.to_string()))
            .route("/stationinfo", answer("stationinfo", stations.to_string()))
            .route("/archive", answer("archive", csv.into()));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
        MetarClient::at(&url, &format!("{url}/archive")).unwrap()
    }

    fn add_flight(db: &Database, id: i64, start: &str) {
        let flight = serde_json::from_value(json!({
            "id": id, "file_name": "a", "display_name": "a", "duration_secs": 60.0,
            "start_time": start, "home_lat": 40.01234, "home_lon": -105.01234,
            "point_count": 0, "photo_count": 0, "video_count": 0,
        }))
        .unwrap();
        db.insert_flight(&flight).unwrap();
    }

    fn station(db: &Database, id: i64) -> Option<String> {
        match db.flight_weather(id).unwrap() {
            FlightWeather::Found { metar } => Some(metar.raw),
            _ => None,
        }
    }

    #[tokio::test]
    async fn new_flights_come_first_and_failures_are_tried_again() {
        let dir = tempfile::tempdir().unwrap();
        let db = Arc::new(Database::new(dir.path().to_path_buf(), "default").unwrap());
        add_flight(&db, 1, "2024-05-01T12:00:00Z");
        add_flight(&db, 2, "2026-12-20T18:00:00Z");
        let weather = Arc::new(Weather::default());
        let mut worker = Worker::new(serve(weather.clone()).await);
        let open = [Arc::downgrade(&db)];
        let asked = || std::mem::take(&mut *weather.asked.lock().unwrap());

        // Uploaded ten minutes after takeoff.
        let mut now: DateTime<Utc> = "2026-12-20T18:10:00Z".parse().unwrap();
        weather.down.store(true, Ordering::Relaxed);
        worker.step(&open, now).await;
        worker.step(&open, now).await;
        assert_eq!(asked().len(), 2, "one request to each");
        worker.step(&open, now).await;
        assert!(asked().is_empty(), "both are left alone for now");

        weather.down.store(false, Ordering::Relaxed);
        now += PAUSE_AFTER_FAILURE;
        assert_eq!(worker.step(&open, now).await, BETWEEN_REQUESTS);
        assert!(station(&db, 2).unwrap().contains("201755Z"));
        let requests = asked();
        assert_eq!(requests.len(), 1);
        assert!(requests[0].contains("date=20261220_1815") && requests[0].contains("hours=2"));
        assert!(
            !requests[0].contains("0123"),
            "no exact place: {}",
            requests[0]
        );

        assert_eq!(worker.step(&open, now).await, IDLE);
        assert!(station(&db, 1).unwrap().contains("011150Z"));
        let requests = asked();
        assert!(
            requests[1].contains("station=AAA") && requests[1].contains("sts=2024-05-01T11%3A00Z")
        );

        // Once more when all reports around takeoff are in, then never again.
        worker.step(&open, now).await;
        assert!(asked().is_empty());
        now = "2026-12-20T19:15:00Z".parse().unwrap();
        worker.step(&open, now).await;
        let requests = asked();
        assert_eq!(requests.len(), 1);
        assert!(requests[0].contains("date=20261220_1900"));
        for _ in 0..3 {
            now += chrono::Duration::days(40);
            worker.step(&open, now).await;
        }
        assert!(asked().is_empty());

        // A closed profile is not kept open.
        add_flight(&db, 3, "2026-12-21T18:00:00Z");
        drop(db);
        worker.step(&open, now).await;
        assert!(asked().is_empty());
    }
}
