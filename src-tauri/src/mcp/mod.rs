//! Profile-scoped, read-only MCP transport. Pairing administration is never an MCP tool.
mod http;
pub mod storage;
#[cfg(test)]
mod tests;

use crate::{chat::tools, database::Database};
use axum::Router;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tokio::sync::watch;

pub type Resolver = Arc<dyn Fn(&str) -> Result<Arc<Database>, String> + Send + Sync>;
pub const VERSIONS: &[&str] = &["2025-11-25", "2025-06-18", "2025-03-26"];
pub struct Server {
    pub root: PathBuf,
    pub resolver: Resolver,
    /// False when the configured public address is invalid; nothing can connect then.
    available: bool,
    /// For profiles whose switch in Settings was never used.
    enabled_by_default: bool,
    endpoint: Option<String>,
    analyses: Mutex<HashMap<(String, String), (Instant, Arc<tokio::sync::Mutex<tools::Session>>)>>,
    rates: Mutex<HashMap<String, (Instant, u32)>>,
    jobs: Mutex<HashMap<String, watch::Sender<bool>>>,
}
/// ODL_MCP_ENABLED is where profiles start; Settings turns each one on or off.
pub fn enabled_by_default() -> bool {
    std::env::var("ODL_MCP_ENABLED").is_ok_and(|s| s == "true" || s == "1")
}
pub fn public_endpoint() -> Result<Option<String>, String> {
    let Some(value) = std::env::var("ODL_MCP_PUBLIC_URL")
        .ok()
        .filter(|s| !s.trim().is_empty())
    else {
        return Ok(None);
    };
    let url = reqwest::Url::parse(value.trim())
        .map_err(|_| "ODL_MCP_PUBLIC_URL must be an absolute HTTP(S) URL ending in /mcp")?;
    if !["http", "https"].contains(&url.scheme())
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || !url.path().ends_with("/mcp")
    {
        return Err("ODL_MCP_PUBLIC_URL must be an absolute HTTP(S) URL ending in /mcp, without credentials, query or fragment".into());
    }
    Ok(Some(url.to_string()))
}
impl Server {
    pub fn new(
        root: PathBuf,
        available: bool,
        enabled_by_default: bool,
        endpoint: Option<String>,
        resolver: Resolver,
    ) -> Arc<Self> {
        Arc::new(Self {
            root,
            resolver,
            available,
            enabled_by_default,
            endpoint,
            analyses: Mutex::new(HashMap::new()),
            rates: Mutex::new(HashMap::new()),
            jobs: Mutex::new(HashMap::new()),
        })
    }
    pub fn enabled(&self, profile: &str) -> bool {
        self.available && storage::is_enabled(&self.root, profile, self.enabled_by_default)
    }
    /// Whether any profile lets agents in. Otherwise the endpoint answers as if it did not exist.
    pub fn reachable(&self) -> bool {
        self.available && storage::any_enabled(&self.root, self.enabled_by_default)
    }
    pub fn router(self: &Arc<Self>) -> Router {
        http::router(self.clone())
    }
    pub fn authorize(&self, token: &str) -> Result<storage::Grant, String> {
        let grant = storage::validate(&self.root, token)?;
        if !self.enabled(&grant.profile) {
            return Err("MCP is turned off for this profile".into());
        }
        Ok(grant)
    }
    pub fn status(&self, profile: &str) -> Result<Value, String> {
        let store = storage::inspect(&self.root)?;
        let tokens: Vec<Value> = store
            .grants
            .iter()
            .filter(|g| g.profile == profile && storage::is_current(&self.root, g).unwrap_or(false))
            .map(storage::Grant::public)
            .collect();
        Ok(
            json!({"enabled":self.enabled(profile),"available":self.available,"profile":profile,
            "endpoint":self.endpoint,"read_only":true,"tokens":tokens,"protocol_versions":VERSIONS}),
        )
    }
    /// Called only by authenticated app administration, never by /mcp.
    pub async fn operation(
        self: &Arc<Self>,
        profile: &str,
        operation: &str,
        payload: Value,
    ) -> Result<Value, String> {
        match operation {
            "status" => self.status(profile),
            "generate" => {
                if !self.enabled(profile) {
                    return Err("Turn on external agents before creating a connection".into());
                }
                let input: Generate = serde_json::from_value(payload)
                    .map_err(|_| "Provide name and timezone only")?;
                let (token, grant) =
                    storage::generate(&self.root, profile, &input.name, &input.timezone)?;
                Ok(json!({"token":token,"connection":grant.public()}))
            }
            "set_enabled" => {
                let enabled = payload
                    .get("enabled")
                    .and_then(Value::as_bool)
                    .ok_or("Provide enabled as true or false")?;
                if enabled && !self.available {
                    return Err("ODL_MCP_PUBLIC_URL is not a valid address".into());
                }
                storage::set_enabled(&self.root, profile, enabled)?;
                self.status(profile)
            }
            "revoke" => {
                let id = payload
                    .get("id")
                    .and_then(Value::as_str)
                    .ok_or("Connection id required")?;
                storage::revoke(&self.root, profile, Some(id))?;
                self.status(profile)
            }
            _ => Err("Unknown MCP administration operation".into()),
        }
    }
    fn take_rate(&self, id: &str) -> Result<(), String> {
        let mut rates = self
            .rates
            .lock()
            .map_err(|_| "MCP rate limiter unavailable")?;
        rates.retain(|_, (started, _)| started.elapsed() < Duration::from_secs(60));
        let entry = rates.entry(id.into()).or_insert((Instant::now(), 0));
        if entry.1 >= 30 {
            return Err("MCP request rate limit reached; wait one minute".into());
        }
        entry.1 += 1;
        Ok(())
    }
    fn analysis(
        &self,
        grant_id: &str,
        args: &Value,
    ) -> Result<Arc<tokio::sync::Mutex<tools::Session>>, String> {
        let id = tools::analysis_id(args)?;
        let mut analyses = self
            .analyses
            .lock()
            .map_err(|_| "Analysis state unavailable")?;
        analyses.retain(|_, (used, session)| {
            used.elapsed() < Duration::from_secs(900) || Arc::strong_count(session) > 1
        });
        let key = (grant_id.to_owned(), id.to_owned());
        if let Some((used, session)) = analyses.get_mut(&key) {
            *used = Instant::now();
            return Ok(session.clone());
        }
        if analyses.len() >= 256 {
            return Err("Analysis queue is full; retry after inactive analyses expire".into());
        }
        let session = Arc::new(tokio::sync::Mutex::new(tools::Session::default()));
        analyses.insert(key, (Instant::now(), session.clone()));
        Ok(session)
    }
    pub fn instructions(grant: &storage::Grant) -> String {
        format!("{} Authorized profile: {}. All date filters and buckets use {}. Each database query is limited to 20 seconds, 500 rows and 512 KB; a complete tool result including all sections and metadata is limited to 900 KB, and an MCP tool call has a 60-second deadline. Up to 30 tool calls/minute per connection; one active assistant database query per profile and four across chat/MCP combined. Queries wait up to 10 seconds in a bounded queue; imports take priority. External correction state is isolated by token and analysis_id and expires after 15 idle minutes. Tables and chart specifications are returned as data; interactive rendering depends on the client. No model-provider credentials are needed. MCP does not persist chat history or analysis results.", tools::INSTRUCTIONS, grant.profile, grant.timezone)
    }
}
#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct Generate {
    name: String,
    timezone: String,
}
