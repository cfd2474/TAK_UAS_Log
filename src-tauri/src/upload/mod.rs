//! Device API: with a key, a flight controller app can push logs to one profile
//! and download that profile's pilot list. It can do nothing else.

pub mod http;
pub mod keys;
mod pilot_list;
mod rate_limit;
mod secrets;
#[cfg(test)]
mod tests;
mod wrong_keys;
