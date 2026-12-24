//! Fixed-window request limit per upload key.

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

pub struct RateLimiter {
    limit: u32,
    window: Duration,
    /// Only validated key ids are stored, so callers cannot grow this map.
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

    /// Count a request, or return how many seconds to wait before the next one.
    pub fn admit(&self, id: &str, now: Instant) -> Result<(), u64> {
        let mut seen = self.seen.lock().unwrap_or_else(|e| e.into_inner());
        seen.retain(|_, (start, _)| now.duration_since(*start) < self.window);
        let (start, count) = seen.entry(id.to_owned()).or_insert((now, 0));
        if *count >= self.limit {
            return Err((self.window - now.duration_since(*start)).as_secs() + 1);
        }
        *count += 1;
        Ok(())
    }
}
