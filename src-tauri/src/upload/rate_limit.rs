//! Fixed-window request limit per upload key or sender.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Senders can be made up, so stop adding new ones at some point.
const MAX_IDS: usize = 10_000;

pub struct RateLimiter {
    limit: u32,
    window: Duration,
    seen: Mutex<HashMap<String, (Instant, u32)>>,
}

impl RateLimiter {
    pub fn new(limit: u32, window: Duration) -> Self {
        Self {
            limit,
            window,
            seen: Mutex::new(HashMap::new()),
        }
    }

    /// Count a request and return how many are left, or how many seconds to
    /// wait before the next one.
    pub fn admit(&self, id: &str, now: Instant) -> Result<u32, u64> {
        let mut seen = self.seen.lock().unwrap_or_else(|e| e.into_inner());
        seen.retain(|_, (start, _)| now.duration_since(*start) < self.window);
        if seen.len() >= MAX_IDS && !seen.contains_key(id) {
            return Err(self.window.as_secs());
        }
        let (start, count) = seen.entry(id.to_owned()).or_insert((now, 0));
        if *count >= self.limit {
            return Err((self.window - now.duration_since(*start)).as_secs() + 1);
        }
        *count += 1;
        Ok(self.limit - *count)
    }
}
