//! Upload keys. Uploads are checked against hashes; `secrets` keeps an
//! encrypted copy of each key so it can be viewed again.
//!
//! Keys last until they are revoked. An expiry would silently stop uploads
//! from devices in the field.

use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
};

use chrono::Utc;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use super::secrets;

const PREFIX: &str = "odl_up_";
const KEY_LENGTH: usize = PREFIX.len() + 64;
pub const MAX_KEYS_PER_PROFILE: usize = 20;

static LOCK: Mutex<()> = Mutex::new(());

#[derive(Default, Serialize, Deserialize)]
struct Store {
    keys: Vec<StoredKey>,
}

#[derive(Clone, Serialize, Deserialize)]
struct StoredKey {
    #[serde(flatten)]
    info: KeyInfo,
    hash: String,
}

/// The part of a key that is safe to show.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct KeyInfo {
    pub id: String,
    pub name: String,
    pub profile: String,
    pub created_at: String,
    pub last_used_at: Option<String>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum KeyError {
    /// Unknown, revoked or malformed key.
    Invalid,
    /// The key store could not be read, so the key may still be good.
    Unavailable(String),
}

fn lock() -> MutexGuard<'static, ()> {
    LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

fn store_path(root: &Path) -> PathBuf {
    root.join("upload_keys.json")
}

fn digest(key: &str) -> String {
    format!("{:x}", Sha256::digest(key.as_bytes()))
}

fn read(root: &Path) -> Result<Store, String> {
    match fs::read(store_path(root)) {
        Ok(data) => {
            serde_json::from_slice(&data).map_err(|_| "Upload key settings are invalid".into())
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Store::default()),
        Err(_) => Err("Cannot read upload key settings".into()),
    }
}

/// Write to a private temporary file and rename it, so a crash cannot leave a
/// half-written store.
fn write(root: &Path, store: &Store) -> Result<(), String> {
    let temp = root.join(format!(".upload_keys.{}.tmp", uuid::Uuid::new_v4()));
    let result = (|| -> std::io::Result<()> {
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&temp)?;
        file.write_all(&serde_json::to_vec(store)?)?;
        file.sync_all()?;
        fs::rename(&temp, store_path(root))
    })();
    result.map_err(|e| {
        let _ = fs::remove_file(&temp);
        log::error!("Failed to save upload keys: {}", e);
        "Cannot save upload key settings".to_string()
    })
}

pub fn list(root: &Path, profile: &str) -> Result<Vec<KeyInfo>, String> {
    let _guard = lock();
    Ok(read(root)?
        .keys
        .into_iter()
        .map(|key| key.info)
        .filter(|info| info.profile == profile)
        .collect())
}

/// Create a key and return it with its public details.
pub fn create(root: &Path, profile: &str, name: &str) -> Result<(String, KeyInfo), String> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 80 || name.chars().any(char::is_control) {
        return Err("Key name must contain 1–80 characters".into());
    }
    let _guard = lock();
    let mut store = read(root)?;
    if store
        .keys
        .iter()
        .filter(|key| key.info.profile == profile)
        .count()
        >= MAX_KEYS_PER_PROFILE
    {
        return Err(format!(
            "Revoke an existing key first (maximum {} per profile)",
            MAX_KEYS_PER_PROFILE
        ));
    }
    let mut bytes = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    let secret: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    let key = format!("{PREFIX}{secret}");
    let info = KeyInfo {
        id: uuid::Uuid::new_v4().to_string(),
        name: name.into(),
        profile: profile.into(),
        created_at: Utc::now().to_rfc3339(),
        last_used_at: None,
    };
    store.keys.push(StoredKey {
        info: info.clone(),
        hash: digest(&key),
    });
    secrets::save(root, profile, &info.id, &key)?;
    if let Err(e) = write(root, &store) {
        let _ = secrets::forget(root, profile, &info.id);
        return Err(e);
    }
    Ok((key, info))
}

pub fn validate(root: &Path, key: &str) -> Result<KeyInfo, KeyError> {
    if !key.starts_with(PREFIX) || key.len() != KEY_LENGTH {
        return Err(KeyError::Invalid);
    }
    let hash = digest(key);
    let info = {
        let _guard = lock();
        read(root).map_err(KeyError::Unavailable)?
    }
    .keys
    .into_iter()
    .find(|stored| stored.hash == hash)
    .ok_or(KeyError::Invalid)?
    .info;
    // Never let a key bring a deleted profile back to life.
    if !crate::database::profile_exists(root, &info.profile) {
        return Err(KeyError::Invalid);
    }
    Ok(info)
}

/// The key itself, for showing in Settings. `None` if the profile has no such
/// key, or if it was created before keys could be viewed.
pub fn reveal(root: &Path, profile: &str, id: &str) -> Result<Option<String>, String> {
    if !list(root, profile)?.iter().any(|info| info.id == id) {
        return Ok(None);
    }
    secrets::load(root, profile, id)
}

/// Ids of this profile's keys that `reveal` can return.
pub fn viewable(root: &Path, profile: &str) -> std::collections::BTreeSet<String> {
    secrets::ids(root, profile).unwrap_or_else(|e| {
        log::error!("Stored upload keys cannot be viewed: {e}");
        Default::default()
    })
}

pub fn record_use(root: &Path, id: &str) -> Result<(), String> {
    let _guard = lock();
    let mut store = read(root)?;
    if let Some(key) = store.keys.iter_mut().find(|key| key.info.id == id) {
        key.info.last_used_at = Some(Utc::now().to_rfc3339());
        write(root, &store)?;
    }
    Ok(())
}

/// Revoke one key. Returns false if this profile has no such key.
pub fn revoke(root: &Path, profile: &str, id: &str) -> Result<bool, String> {
    let removed = remove(root, |info| info.profile == profile && info.id == id)?;
    // The key has already stopped working, so this must not fail the revocation.
    if removed {
        if let Err(e) = secrets::forget(root, profile, id) {
            log::warn!("Could not remove the stored copy of a revoked upload key: {e}");
        }
    }
    Ok(removed)
}

pub fn revoke_profile(root: &Path, profile: &str) -> Result<(), String> {
    remove(root, |info| info.profile == profile)?;
    secrets::forget_profile(root, profile)
}

fn remove(root: &Path, matches: impl Fn(&KeyInfo) -> bool) -> Result<bool, String> {
    let _guard = lock();
    let mut store = read(root)?;
    let before = store.keys.len();
    store.keys.retain(|key| !matches(&key.info));
    let removed = store.keys.len() != before;
    if removed {
        write(root, &store)?;
    }
    Ok(removed)
}
