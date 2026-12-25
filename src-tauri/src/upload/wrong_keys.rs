//! Slows down whoever keeps sending wrong upload keys.
//!
//! A working key is never refused here: devices can share an address with the
//! sender of wrong keys, or a proxy may hide all addresses, and their logs must
//! still arrive. Keys are 256 random bits, so guessing one is not a real risk.

use std::net::{IpAddr, Ipv6Addr};
use std::time::{Duration, Instant};

use axum::http::HeaderMap;

use super::rate_limit::RateLimiter;

const WRONG_KEYS_PER_MINUTE: u32 = 10;

pub struct WrongKeys(RateLimiter);

impl WrongKeys {
    pub fn new() -> Self {
        Self(RateLimiter::new(
            WRONG_KEYS_PER_MINUTE,
            Duration::from_secs(60),
        ))
    }

    /// Count a wrong key, or return how many seconds its sender must wait.
    pub fn record(&self, headers: &HeaderMap, now: Instant) -> Result<(), u64> {
        let sender = client_address(headers).map(network);
        let sender = sender.map_or("an unknown address".into(), |address| address.to_string());
        let left = self.0.admit(&sender, now)?;
        if left == 0 {
            log::warn!(
                "[UPLOAD] {WRONG_KEYS_PER_MINUTE} wrong upload keys from {sender} within a minute"
            );
        }
        Ok(())
    }
}

/// The client as seen by the outermost proxy we can rely on. nginx adds the
/// last address itself; if that is a local proxy, the one before is the
/// address that proxy saw. Anything further left can be made up.
fn client_address(headers: &HeaderMap) -> Option<IpAddr> {
    let forwarded = headers.get("x-forwarded-for")?.to_str().ok()?;
    let mut addresses = forwarded.rsplit(',').map(|part| part.trim().parse().ok());
    let nearest: IpAddr = addresses.next()??;
    if !is_local(nearest) {
        return Some(nearest);
    }
    Some(addresses.next().flatten().unwrap_or(nearest))
}

fn is_local(address: IpAddr) -> bool {
    match address.to_canonical() {
        IpAddr::V4(v4) => v4.is_private() || v4.is_loopback() || v4.is_link_local(),
        IpAddr::V6(v6) => {
            let first = v6.segments()[0];
            v6.is_loopback() || first & 0xfe00 == 0xfc00 || first & 0xffc0 == 0xfe80
        }
    }
}

/// One IPv6 customer has a whole /64 to choose addresses from.
fn network(address: IpAddr) -> IpAddr {
    match address.to_canonical() {
        IpAddr::V6(v6) => {
            let [a, b, c, d, ..] = v6.segments();
            Ipv6Addr::new(a, b, c, d, 0, 0, 0, 0).into()
        }
        v4 => v4,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sender(forwarded: &str) -> Option<String> {
        let mut headers = HeaderMap::new();
        headers.insert("x-forwarded-for", forwarded.parse().unwrap());
        client_address(&headers).map(|address| network(address).to_string())
    }

    #[test]
    fn finds_the_client_behind_a_local_proxy_and_ignores_made_up_addresses() {
        for (forwarded, expected) in [
            ("203.0.113.5", Some("203.0.113.5")),
            ("203.0.113.5, 172.18.0.2", Some("203.0.113.5")),
            ("198.51.100.9, 203.0.113.5", Some("203.0.113.5")),
            ("198.51.100.9, 203.0.113.5, 172.18.0.2", Some("203.0.113.5")),
            ("192.168.1.7, 172.18.0.2", Some("192.168.1.7")),
            ("172.18.0.1", Some("172.18.0.1")),
            ("nonsense, 172.18.0.1", Some("172.18.0.1")),
            ("2001:db8:1:2:3:4:5:6, fd00::1", Some("2001:db8:1:2::")),
            ("::ffff:203.0.113.5", Some("203.0.113.5")),
            ("nonsense", None),
        ] {
            assert_eq!(sender(forwarded).as_deref(), expected, "{forwarded}");
        }
        assert_eq!(client_address(&HeaderMap::new()), None);
    }
}
