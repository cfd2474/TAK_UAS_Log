//! Synthetic keys and flights only.

use std::time::{Duration, Instant};

use reqwest::{RequestBuilder, Response, StatusCode};
use serde_json::{json, Value};

use super::{http::MAX_FILE_BYTES, keys, rate_limit::RateLimiter};
use crate::server::{build_router_with_mcp, WebAppState};

struct Fixture {
    root: tempfile::TempDir,
    state: WebAppState,
    url: String,
    client: reqwest::Client,
    task: tokio::task::JoinHandle<()>,
}

impl Drop for Fixture {
    fn drop(&mut self) {
        self.task.abort();
    }
}

impl Fixture {
    async fn new() -> Self {
        let root = tempfile::tempdir().unwrap();
        let state = WebAppState::chat_test_state(root.path().into());
        for profile in ["default", "pilot"] {
            state.db_for_profile(profile).unwrap();
        }
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let router = build_router_with_mcp(state.clone(), false, Ok(None));
        let task = tokio::spawn(async move {
            axum::serve(listener, router).await.unwrap();
        });
        Self {
            root,
            state,
            url,
            client: reqwest::Client::new(),
            task,
        }
    }

    fn key(&self, profile: &str) -> String {
        keys::create(self.root.path(), profile, "Tablet").unwrap().0
    }

    fn upload_request(&self, key: &str, body: Vec<u8>) -> RequestBuilder {
        self.client
            .post(format!("{}/upload/v1/logs", self.url))
            .bearer_auth(key)
            .header("Content-Type", "multipart/form-data; boundary=synthetic")
            .body(body)
    }

    async fn upload(&self, key: &str, name: &str, data: impl AsRef<[u8]>) -> Response {
        let request = self.upload_request(key, form(name, data.as_ref()));
        request.send().await.unwrap()
    }

    fn flights(&self, profile: &str) -> usize {
        let db = self.state.db_for_profile(profile).unwrap();
        db.get_all_flights().unwrap().len()
    }
}

fn form(name: &str, data: &[u8]) -> Vec<u8> {
    let mut body = format!(
        "--synthetic\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{name}\"\r\n\r\n"
    )
    .into_bytes();
    body.extend_from_slice(data);
    body.extend_from_slice(b"\r\n--synthetic--\r\n");
    body
}

/// A short flight in the Open DroneLog CSV format.
fn csv(start_time: &str) -> String {
    let metadata = json!({
        "drone_model": "Synthetic", "drone_serial": "SYNTH-1",
        "battery_serial": "BATT-1", "start_time": start_time,
        "tags": [{ "tag": "Pilot 2", "tag_type": "auto" }],
    })
    .to_string()
    .replace('"', "\"\"");
    let mut text = String::from(
        "time_s,lat,lng,altitude_m,distance_to_home_m,height_m,battery_percent,metadata\n",
    );
    for second in 0..30 {
        let metadata = if second == 0 {
            format!("\"{metadata}\"")
        } else {
            String::new()
        };
        text += &format!(
            "{second}.0,{},-117.0,{second}.0,{second}.0,{second}.0,90,{metadata}\n",
            34.0 + f64::from(second) * 0.00001
        );
    }
    text
}

fn files(dir: &std::path::Path) -> Vec<std::path::PathBuf> {
    let paths = std::fs::read_dir(dir).unwrap().map(|e| e.unwrap().path());
    paths
        .flat_map(|path| {
            if path.is_dir() {
                files(&path)
            } else {
                vec![path]
            }
        })
        .collect()
}

async fn body(response: Response) -> Value {
    response.json().await.unwrap()
}

#[tokio::test]
async fn imports_into_the_keys_profile_and_accepts_retries() {
    let f = Fixture::new().await;
    let key = f.key("pilot");
    let log = csv("2026-01-02T03:04:05Z");

    let first = f.upload(&key, "flight.csv", &log).await;
    assert_eq!(first.status(), StatusCode::CREATED);
    let first = body(first).await;
    assert_eq!(first["status"], "imported");
    assert_eq!(first["point_count"], 30);
    assert_eq!((f.flights("pilot"), f.flights("default")), (1, 0));

    // Same bytes, then the same flight re-exported with different bytes.
    for data in [log.clone(), log + "\n"] {
        let retry = f.upload(&key, "flight.csv", data).await;
        assert_eq!(retry.status(), StatusCode::OK);
        assert_eq!(body(retry).await["status"], "duplicate");
    }
    assert_eq!(f.flights("pilot"), 1);
    let listed = keys::list(f.root.path(), "pilot").unwrap();
    assert!(listed[0].last_used_at.is_some());
}

#[tokio::test]
async fn only_browser_imports_are_tagged_as_reimported() {
    let f = Fixture::new().await;
    let key = f.key("default");
    let sent = f.upload(&key, "a.csv", csv("2026-01-01T00:00:00Z")).await;
    assert_eq!(sent.status(), StatusCode::CREATED);
    let request = f
        .client
        .post(format!("{}/api/import", f.url))
        .header("X-Profile", "pilot")
        .header("Content-Type", "multipart/form-data; boundary=synthetic")
        .body(form("a.csv", csv("2026-01-01T00:00:00Z").as_bytes()));
    assert_eq!(body(request.send().await.unwrap()).await["success"], true);

    for (profile, reimported) in [("default", false), ("pilot", true)] {
        let db = f.state.db_for_profile(profile).unwrap();
        let tags = db.get_all_unique_tags().unwrap();
        assert!(tags.contains(&"Pilot 2".to_string()), "{tags:?}");
        assert_eq!(tags.contains(&"Re-imported".to_string()), reimported);
    }
}

#[tokio::test]
async fn overlapping_retries_store_one_flight() {
    let f = Fixture::new().await;
    let key = f.key("default");
    let log = csv("2026-02-02T03:04:05Z");
    let (a, b, c) = tokio::join!(
        f.upload(&key, "a.csv", log.clone()),
        f.upload(&key, "a.csv", log.clone()),
        f.upload(&key, "a.csv", log.clone()),
    );
    let mut statuses = [a.status(), b.status(), c.status()];
    statuses.sort();
    assert_eq!(
        statuses,
        [StatusCode::OK, StatusCode::OK, StatusCode::CREATED]
    );
    assert_eq!(f.flights("default"), 1);
}

#[tokio::test]
async fn rejects_missing_wrong_and_revoked_keys() {
    let f = Fixture::new().await;
    let status_url = format!("{}/upload/v1/status", f.url);
    let bare = f.client.get(&status_url).send().await.unwrap();
    assert_eq!(bare.status(), StatusCode::UNAUTHORIZED);

    let (key, info) = keys::create(f.root.path(), "default", "Tablet").unwrap();
    let ok = f.client.get(&status_url).bearer_auth(&key).send().await;
    let ok = ok.unwrap();
    assert_eq!(ok.status(), StatusCode::OK);
    assert_eq!(body(ok).await["key_name"], "Tablet");

    // Another profile cannot revoke it; its own profile can.
    assert!(!keys::revoke(f.root.path(), "pilot", &info.id).unwrap());
    assert!(keys::revoke(f.root.path(), "default", &info.id).unwrap());
    let wrong = format!("odl_up_{}", "0".repeat(64));
    for bad in [key.as_str(), wrong.as_str(), "nonsense", ""] {
        let response = f.upload(bad, "a.csv", csv("2026-01-01T00:00:00Z")).await;
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
        assert_eq!(body(response).await["error"], "invalid_key");
    }
    assert_eq!(f.flights("default"), 0);
}

#[tokio::test]
async fn wrong_keys_are_limited_per_sender_without_stopping_working_keys() {
    let f = Fixture::new().await;
    let key = f.key("default");
    let url = format!("{}/upload/v1/status", f.url);
    let send = |key: String, from: &'static str| {
        let request = f.client.get(&url).bearer_auth(key);
        request.header("X-Forwarded-For", from).send()
    };
    let wrong = |n: usize| format!("odl_up_{n:064}");
    for n in 0..10 {
        let refused = send(wrong(n), "203.0.113.5, 172.18.0.2").await.unwrap();
        assert_eq!(refused.status(), StatusCode::UNAUTHORIZED);
    }
    let limited = send(wrong(10), "203.0.113.5, 172.18.0.2").await.unwrap();
    assert_eq!(limited.status(), StatusCode::TOO_MANY_REQUESTS);
    let wait: u64 = limited.headers()["retry-after"]
        .to_str()
        .unwrap()
        .parse()
        .unwrap();
    assert!((1..=60).contains(&wait));
    assert_eq!(body(limited).await["error"], "rate_limited");

    // Same address with a working key, then another address with a wrong one.
    let works = send(key, "203.0.113.5, 172.18.0.2").await.unwrap();
    assert_eq!(works.status(), StatusCode::OK);
    let other = send(wrong(11), "203.0.113.6, 172.18.0.2").await.unwrap();
    assert_eq!(other.status(), StatusCode::UNAUTHORIZED);
}

#[test]
fn the_rate_limiter_does_not_grow_without_end() {
    let limiter = RateLimiter::new(1, Duration::from_secs(60));
    let start = Instant::now();
    let admitted = (0..10_050).filter(|id| limiter.admit(&id.to_string(), start).is_ok());
    assert_eq!(admitted.count(), 10_000);
    assert!(limiter
        .admit("new", start + Duration::from_secs(61))
        .is_ok());
}

#[tokio::test]
async fn a_key_opens_nothing_else_in_the_app() {
    let f = Fixture::new().await;
    let key = f.key("default");
    for path in ["flights", "upload-keys", "backup", "profiles"] {
        let request = f.client.get(format!("{}/api/{path}", f.url));
        let response = request.bearer_auth(&key).send().await.unwrap();
        assert_eq!(response.status(), StatusCode::FORBIDDEN, "{path}");
    }
    // A session header cannot redirect the upload to another profile.
    let log = form("a.csv", csv("2026-01-01T00:00:00Z").as_bytes());
    let response = f
        .upload_request(&key, log)
        .header("X-Profile", "pilot")
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::CREATED);
    assert_eq!((f.flights("default"), f.flights("pilot")), (1, 0));
}

#[tokio::test]
async fn unusable_files_get_final_errors() {
    let f = Fixture::new().await;
    let key = f.key("default");
    let cases: [(&str, Vec<u8>, StatusCode, &str); 5] = [
        (
            "a.csv",
            b"not,a,flight\n1,2,3\n".to_vec(),
            StatusCode::UNPROCESSABLE_ENTITY,
            "unreadable_log",
        ),
        (
            "a.csv",
            vec![0xff, 0xfe, 0x00, 0x80],
            StatusCode::UNPROCESSABLE_ENTITY,
            "unreadable_log",
        ),
        (
            "a.exe",
            b"MZ".to_vec(),
            StatusCode::UNPROCESSABLE_ENTITY,
            "unsupported_type",
        ),
        ("a.csv", Vec::new(), StatusCode::BAD_REQUEST, "bad_request"),
        (
            "a.csv",
            vec![b'x'; MAX_FILE_BYTES + 1],
            StatusCode::PAYLOAD_TOO_LARGE,
            "too_large",
        ),
    ];
    for (name, data, status, code) in cases {
        let response = f.upload(&key, name, data).await;
        assert_eq!(response.status(), status, "{code}");
        assert_eq!(body(response).await["error"], code);
    }
    assert_eq!(f.flights("default"), 0);
}

#[tokio::test]
async fn a_cut_off_upload_stores_nothing_and_can_be_retried() {
    let f = Fixture::new().await;
    let key = f.key("default");
    let log = csv("2026-01-01T00:00:00Z");
    let mut partial = form("a.csv", log.as_bytes());
    partial.truncate(partial.len() / 2);
    let response = f.upload_request(&key, partial).send().await.unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    assert_eq!(f.flights("default"), 0);
    let retry = f.upload(&key, "a.csv", log).await;
    assert_eq!(retry.status(), StatusCode::CREATED);
}

#[tokio::test]
async fn file_names_cannot_escape_the_upload_folder() {
    let f = Fixture::new().await;
    let key = f.key("default");
    let log = csv("2026-01-01T00:00:00Z");
    let response = f.upload(&key, "../../escaped.csv", log).await;
    assert_eq!(response.status(), StatusCode::CREATED);
    assert!(!f.root.path().join("../../escaped.csv").exists());
    assert!(!f.root.path().join("../escaped.csv").exists());
}

#[tokio::test]
async fn keys_are_managed_per_profile_and_never_stored_in_plain_text() {
    let f = Fixture::new().await;
    let url = format!("{}/api/upload-keys", f.url);
    let create = |profile: &'static str, name: &'static str| {
        f.client
            .post(&url)
            .header("X-Profile", "pilot")
            .json(&json!({ "profile": profile, "name": name }))
            .send()
    };
    assert_eq!(
        create("default", "x").await.unwrap().status(),
        StatusCode::CONFLICT
    );
    assert_eq!(
        create("pilot", "  ").await.unwrap().status(),
        StatusCode::BAD_REQUEST
    );
    let created = body(create("pilot", "Tablet").await.unwrap()).await;
    let key = created["key"].as_str().unwrap();
    for path in files(f.root.path()) {
        let data = std::fs::read(&path).unwrap();
        let found = data.windows(key.len()).any(|part| part == key.as_bytes());
        assert!(!found, "{}", path.display());
    }

    let list = f.client.get(&url).header("X-Profile", "pilot").send().await;
    let list = body(list.unwrap()).await;
    assert_eq!(list["keys"][0]["name"], "Tablet");
    assert!(list["keys"][0].get("hash").is_none());
    let other = body(f.client.get(&url).send().await.unwrap()).await;
    assert_eq!(other["keys"], json!([]));

    let delete = format!("{url}/{}", created["info"]["id"].as_str().unwrap());
    let denied = f.client.delete(&delete).send().await.unwrap();
    assert_eq!(denied.status(), StatusCode::NOT_FOUND);
    let request = f.client.delete(&delete).header("X-Profile", "pilot");
    assert_eq!(request.send().await.unwrap().status(), StatusCode::OK);
    assert_eq!(
        keys::validate(f.root.path(), key).unwrap_err(),
        keys::KeyError::Invalid
    );

    // A locked profile's keys need its session, like everything else in it.
    crate::profile_auth::set_password(f.root.path(), "pilot", "synthetic-pass", None).unwrap();
    let locked = f.client.get(&url).header("X-Profile", "pilot").send().await;
    assert_eq!(locked.unwrap().status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn keys_can_be_viewed_again_only_from_their_own_profile() {
    let f = Fixture::new().await;
    let root = f.root.path();
    let (key, info) = keys::create(root, "pilot", "Tablet").unwrap();
    let url = format!("{}/api/upload-keys/{}/key", f.url, info.id);
    let view = |profile: &'static str| f.client.get(&url).header("X-Profile", profile).send();

    let shown = view("pilot").await.unwrap();
    assert_eq!(shown.status(), StatusCode::OK);
    assert_eq!(shown.headers()["cache-control"], "no-store");
    assert_eq!(body(shown).await["key"], key);
    assert_eq!(
        view("default").await.unwrap().status(),
        StatusCode::NOT_FOUND
    );
    let with_key = f.client.get(&url).bearer_auth(&key).send().await.unwrap();
    assert_eq!(with_key.status(), StatusCode::FORBIDDEN);

    crate::profile_auth::set_password(root, "pilot", "synthetic-pass", None).unwrap();
    assert_eq!(
        view("pilot").await.unwrap().status(),
        StatusCode::UNAUTHORIZED
    );

    keys::revoke(root, "pilot", &info.id).unwrap();
    assert_eq!(keys::reveal(root, "pilot", &info.id).unwrap(), None);
    assert!(keys::viewable(root, "pilot").is_empty());
}

#[tokio::test]
async fn uploads_and_revocation_survive_a_lost_vault() {
    let f = Fixture::new().await;
    let root = f.root.path();
    let (key, info) = keys::create(root, "default", "Tablet").unwrap();
    let url = format!("{}/api/upload-keys", f.url);
    let listed = body(f.client.get(&url).send().await.unwrap()).await;
    assert_eq!(listed["keys"][0]["viewable"], true);

    // Damaged, then absent like a key created before keys could be viewed.
    std::fs::remove_file(root.join("chat/master.key")).unwrap();
    let listed = body(f.client.get(&url).send().await.unwrap()).await;
    assert_eq!(listed["keys"][0]["viewable"], false);
    std::fs::remove_dir_all(root.join("chat")).unwrap();
    let listed = body(f.client.get(&url).send().await.unwrap()).await;
    assert_eq!(listed["keys"][0]["viewable"], false);

    let sent = f.upload(&key, "a.csv", csv("2026-01-01T00:00:00Z")).await;
    assert_eq!(sent.status(), StatusCode::CREATED);
    assert!(keys::revoke(root, "default", &info.id).unwrap());
}

#[tokio::test]
async fn deleting_a_profile_revokes_its_keys() {
    let f = Fixture::new().await;
    let key = f.key("pilot");
    let response = f
        .client
        .post(format!("{}/api/profiles/delete", f.url))
        .json(&json!({ "name": "pilot" }))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    assert!(keys::viewable(f.root.path(), "pilot").is_empty());
    f.state.db_for_profile("pilot").unwrap(); // recreated under the same name
    assert_eq!(
        keys::validate(f.root.path(), &key).unwrap_err(),
        keys::KeyError::Invalid
    );
}

#[test]
fn an_unreadable_key_store_is_not_reported_as_a_bad_key() {
    let root = tempfile::tempdir().unwrap();
    let (key, _) = keys::create(root.path(), "default", "Tablet").unwrap();
    std::fs::write(root.path().join("upload_keys.json"), "{").unwrap();
    assert!(matches!(
        keys::validate(root.path(), &key),
        Err(keys::KeyError::Unavailable(_))
    ));
}

#[test]
fn the_rate_limit_is_per_key_and_recovers() {
    let limiter = RateLimiter::new(2, Duration::from_secs(60));
    let start = Instant::now();
    assert!(limiter.admit("a", start).is_ok());
    assert!(limiter.admit("a", start).is_ok());
    assert!(limiter.admit("a", start).unwrap_err() <= 61);
    assert!(limiter.admit("b", start).is_ok());
    assert!(limiter.admit("a", start + Duration::from_secs(61)).is_ok());
}

#[tokio::test]
async fn a_key_downloads_the_pilot_list_of_its_profile() {
    let f = Fixture::new().await;
    let key = f.key("default");
    let url = format!("{}/upload/v1/pilots.csv", f.url);
    let add = |profile: &str, pilot: Value| {
        let db = f.state.db_for_profile(profile).unwrap();
        db.create_pilot(&serde_json::from_value(pilot).unwrap())
            .unwrap();
    };
    add(
        "default",
        json!({"name": "Jane Doe", "pilotId": "107-1", "agency": "County",
            "credentials": {"type": "part107", "licenseNumber": "L-1", "notes": "Night",
                "issuedOn": "2025-06-01", "expiresOn": "2027-06-01"}}),
    );
    add("pilot", json!({"name": "Other Profile"}));

    let first = f.client.get(&url).bearer_auth(&key).send().await.unwrap();
    assert_eq!(first.status(), StatusCode::OK);
    assert_eq!(first.headers()["content-type"], "text/csv; charset=utf-8");
    let version = first.headers()["etag"].to_str().unwrap().to_owned();
    assert_eq!(
        first.text().await.unwrap(),
        "Name,Agency,Pilot ID\r\nJane Doe,County,107-1\r\n"
    );

    let again = |version: String| {
        let request = f.client.get(&url).bearer_auth(&key);
        request.header("If-None-Match", version).send()
    };
    for known in [version.clone(), format!("W/{version}")] {
        let same = again(known).await.unwrap();
        assert_eq!(same.status(), StatusCode::NOT_MODIFIED);
        assert_eq!(same.text().await.unwrap(), "");
    }
    add("default", json!({"name": "Bob"}));
    let changed = again(version).await.unwrap();
    assert_eq!(changed.status(), StatusCode::OK);
    assert!(changed.text().await.unwrap().contains("Bob,,"));

    let without_key = f.client.get(&url).send().await.unwrap();
    assert_eq!(without_key.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn every_accepted_request_counts_as_use_of_its_key() {
    let f = Fixture::new().await;
    let key = f.key("default");
    let other = f.key("pilot");
    let last_use = |profile: &str| {
        let keys = keys::list(f.root.path(), profile).unwrap();
        keys[0].last_used_at.clone()
    };
    let status = format!("{}/upload/v1/status", f.url);
    let pilots = format!("{}/upload/v1/pilots.csv", f.url);
    let get = |url: &str, key: &str| f.client.get(url).bearer_auth(key);

    let refused = get(&status, "wrong").send().await.unwrap();
    assert_eq!(refused.status(), StatusCode::UNAUTHORIZED);
    assert_eq!(last_use("default"), None);

    get(&status, &key).send().await.unwrap();
    let after_status = last_use("default");
    assert!(after_status.is_some());

    let list = get(&pilots, &key).send().await.unwrap();
    assert_eq!(list.status(), StatusCode::OK);
    let after_list = last_use("default");
    assert!(after_list > after_status);

    let version = list.headers()["etag"].clone();
    let request = get(&pilots, &key).header("If-None-Match", version);
    let same = request.send().await.unwrap();
    assert_eq!(same.status(), StatusCode::NOT_MODIFIED);
    assert!(last_use("default") > after_list);

    assert_eq!(last_use("pilot"), None);
    get(&pilots, &other).send().await.unwrap();
    assert!(last_use("pilot").is_some());
}

#[tokio::test]
async fn keeps_the_pilot_and_offers_the_pilot_list_only_to_users() {
    let f = Fixture::new().await;
    let key = f.key("default");
    let pilot =
        r#"{""pilot"":{""name"":""Jane Doe"",""pilot_id"":""107-1"",""agency"":""County""},"#;
    let log = csv("2026-01-02T03:04:05Z").replacen("\"{", &format!("\"{pilot}"), 1);
    let sent = f.upload(&key, "flight.csv", &log).await;
    assert_eq!(sent.status(), StatusCode::CREATED);

    let pilots = format!("{}/api/pilots", f.url);
    let denied = f
        .client
        .get(&pilots)
        .bearer_auth(&key)
        .send()
        .await
        .unwrap();
    assert_eq!(denied.status(), StatusCode::FORBIDDEN);

    let list = body(f.client.get(&pilots).send().await.unwrap()).await;
    let jane = &list[0];
    assert_eq!(jane["name"], "Jane Doe");
    assert_eq!(jane["pilotId"], "107-1");
    assert_eq!(jane["agency"], "County");
    assert_eq!(jane["flightCount"], 1);
    let record = format!("{pilots}/{}", jane["id"].as_str().unwrap());

    let flights = format!("{}/api/flights", f.url);
    let flight = body(f.client.get(&flights).send().await.unwrap()).await[0].clone();
    assert_eq!(flight["pilot"]["id"], jane["id"]);

    let status = |request: RequestBuilder| async { request.send().await.unwrap().status() };
    let same = json!({"name": "Jane", "pilotId": "107-1", "agency": "COUNTY"});
    assert_eq!(
        status(f.client.post(&pilots).json(&same)).await,
        StatusCode::CONFLICT
    );
    assert_eq!(
        status(f.client.put(&record).json(&same)).await,
        StatusCode::OK
    );
    let licensed = json!({"name": "Jane", "pilotId": "107-1", "agency": "County",
        "credentials": {"type": "part107", "licenseNumber": "L-1",
            "issuedOn": "2025-06-01", "expiresOn": null, "notes": "Night"}});
    let saved = body(f.client.put(&record).json(&licensed).send().await.unwrap()).await;
    assert!(saved.get("credentials").is_none());
    let list = body(f.client.get(&pilots).send().await.unwrap()).await;
    assert_eq!(list[0]["credentials"], licensed["credentials"]);
    let unknown = json!({"name": "Jane", "credentials": {"type": "captain"}});
    assert_eq!(
        status(f.client.put(&record).json(&unknown)).await,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    let all_flights = body(f.client.get(&flights).send().await.unwrap()).await;
    assert!(!all_flights.to_string().contains("L-1"));
    let import = format!("{pilots}/import");
    let file = json!({"pilots": [{"name": "Bob"}, {"name": "bob"}, {"agency": "City"}]});
    let results = body(f.client.post(&import).json(&file).send().await.unwrap()).await;
    assert_eq!(
        results,
        json!([{"result": "added"}, {"result": "repeats", "reason": 0},
               {"result": "invalid", "reason": "enter a name or a pilot ID"}])
    );
    let with_key = f.client.post(&import).bearer_auth(&key).json(&file);
    assert_eq!(status(with_key).await, StatusCode::FORBIDDEN);
    let blank = json!({"agency": "County"});
    assert_eq!(
        status(f.client.post(&pilots).json(&blank)).await,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(status(f.client.delete(&record)).await, StatusCode::CONFLICT);

    let assign = format!("{flights}/pilot");
    let ids = json!([flight["id"]]);
    let missing = json!({"flight_ids": ids});
    assert_eq!(
        status(f.client.put(&assign).json(&missing)).await,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    let nobody = json!({"flight_ids": ids, "pilot": null});
    assert_eq!(
        status(f.client.put(&assign).json(&nobody)).await,
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        status(f.client.delete(&record)).await,
        StatusCode::NO_CONTENT
    );
}
