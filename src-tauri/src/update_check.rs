//! Tells whether a newer version has been published. It asks GitHub for the
//! latest release and remembers the answer, so that GitHub hears from a server
//! only a few times a day, however many people use it.

use serde::Deserialize;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;

const LATEST_RELEASE: &str = "https://api.github.com/repos/cfd2474/TAK_UAS_Log/releases/latest";
const ASK_AGAIN: Duration = Duration::from_secs(6 * 60 * 60);
const ASK_AGAIN_AFTER_FAILURE: Duration = Duration::from_secs(60 * 60);

type Number = (u32, u32, u32);

#[derive(Deserialize)]
struct Release {
    tag_name: String,
}

#[derive(Default)]
struct Answer {
    latest: Option<Number>,
    ask_again_at: Option<Instant>,
}

pub struct UpdateCheck {
    url: String,
    running: &'static str,
    answer: Mutex<Answer>,
}

impl Default for UpdateCheck {
    fn default() -> Self {
        Self::at(LATEST_RELEASE, crate::version::VERSION)
    }
}

impl UpdateCheck {
    fn at(url: &str, running: &'static str) -> Self {
        Self { url: url.into(), running, answer: Mutex::default() }
    }

    /// The latest version if it is newer than the running one. `None` also
    /// when GitHub cannot be reached, as on servers without internet access.
    pub async fn newer_version(&self) -> Option<String> {
        // Held while asking, so that requests arriving together ask once.
        let mut answer = self.answer.lock().await;
        if answer.ask_again_at.map_or(true, |at| Instant::now() >= at) {
            let wait = match self.ask().await {
                Ok(latest) => {
                    answer.latest = Some(latest);
                    ASK_AGAIN
                }
                Err(e) => {
                    log::debug!("Could not check for updates: {e}");
                    ASK_AGAIN_AFTER_FAILURE
                }
            };
            answer.ask_again_at = Some(Instant::now() + wait);
        }
        let latest = answer.latest?;
        (latest > number(self.running)?).then(|| format!("{}.{}.{}", latest.0, latest.1, latest.2))
    }

    async fn ask(&self) -> Result<Number, String> {
        let release: Release = reqwest::Client::builder()
            .user_agent("flight-log-server")
            .timeout(Duration::from_secs(10))
            .build()
            .map_err(|e| e.to_string())?
            .get(&self.url)
            .send()
            .await
            .and_then(|response| response.error_for_status())
            .map_err(|e| e.to_string())?
            .json()
            .await
            .map_err(|e| e.to_string())?;
        number(&release.tag_name).ok_or_else(|| "the release has no usable number".to_string())
    }
}

/// Reads "1.2.3" or "v1.2.3".
fn number(text: &str) -> Option<Number> {
    let mut parts = text.strip_prefix('v').unwrap_or(text).split('.').map(|part| part.parse().ok());
    let number = (parts.next()??, parts.next()??, parts.next()??);
    parts.next().is_none().then_some(number)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{http::StatusCode, routing::get, Router};
    use std::sync::{atomic::{AtomicUsize, Ordering}, Arc};

    /// A stand-in for GitHub that counts how often it is asked.
    async fn github(status: StatusCode, body: &'static str) -> (String, Arc<AtomicUsize>) {
        let asked = Arc::new(AtomicUsize::new(0));
        let count = asked.clone();
        let app = Router::new().route("/latest", get(move || async move {
            count.fetch_add(1, Ordering::SeqCst);
            (status, body)
        }));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}/latest", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        (url, asked)
    }

    #[tokio::test]
    async fn update_check_reports_only_newer_versions_and_asks_once() {
        let (url, asked) = github(StatusCode::OK, r#"{"tag_name":"v4.10.0","draft":false}"#).await;
        let old = UpdateCheck::at(&url, "4.9.3");
        assert_eq!(old.newer_version().await.as_deref(), Some("4.10.0"));
        assert_eq!(old.newer_version().await.as_deref(), Some("4.10.0"));
        assert_eq!(asked.load(Ordering::SeqCst), 1);
        assert_eq!(UpdateCheck::at(&url, "4.10.0").newer_version().await, None);
        assert_eq!(UpdateCheck::at(&url, "5.0.0").newer_version().await, None);
    }

    #[tokio::test]
    async fn update_check_is_silent_and_waits_when_github_fails() {
        for (status, body) in [(StatusCode::FORBIDDEN, "{}"), (StatusCode::OK, "no json"), (StatusCode::OK, r#"{"tag_name":"nightly"}"#)] {
            let (url, asked) = github(status, body).await;
            let check = UpdateCheck::at(&url, "4.9.3");
            assert_eq!(check.newer_version().await, None);
            assert_eq!(check.newer_version().await, None);
            assert_eq!(asked.load(Ordering::SeqCst), 1);
        }
        assert_eq!(UpdateCheck::at("http://127.0.0.1:1/latest", "4.9.3").newer_version().await, None);
    }

    #[test]
    fn update_check_reads_version_numbers() {
        assert_eq!(number("v4.30.0"), Some((4, 30, 0)));
        assert_eq!(number("4.30.0"), Some((4, 30, 0)));
        for bad in ["", "v4.30", "4.30.0.1", "4.30.0-beta"] {
            assert_eq!(number(bad), None, "{bad}");
        }
    }
}
