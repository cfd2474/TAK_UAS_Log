//! Device upload API: lets a flight controller app push logs with a key that
//! can only upload, and only to one profile.

pub mod http;
pub mod keys;
mod rate_limit;
mod secrets;
#[cfg(test)]
mod tests;
mod wrong_keys;
