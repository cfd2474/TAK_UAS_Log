//! Encrypted copies of upload keys, so they can be viewed again in Settings.
//!
//! Uses the chat vault's encryption and master key, with a separate file per
//! profile. Uploads are checked against the hashes in `keys`, so a damaged
//! vault only stops keys from being viewed.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use crate::chat::storage;

/// Key id to key.
type Vault = BTreeMap<String, String>;

/// Profile names cannot contain a colon, so this never collides with a chat vault.
fn vault_name(profile: &str) -> String {
    format!("upload-keys:{profile}")
}

pub fn save(root: &Path, profile: &str, id: &str, key: &str) -> Result<(), String> {
    storage::update(root, &vault_name(profile), |vault: &mut Vault| {
        vault.insert(id.into(), key.into());
        Ok(())
    })
    .map_err(|e| format!("Cannot store the upload key: {e}"))
}

pub fn load(root: &Path, profile: &str, id: &str) -> Result<Option<String>, String> {
    let mut vault: Vault = storage::read(root, &vault_name(profile))?;
    Ok(vault.remove(id))
}

/// Ids of the keys that can be viewed.
pub fn ids(root: &Path, profile: &str) -> Result<BTreeSet<String>, String> {
    let vault: Vault = storage::read(root, &vault_name(profile))?;
    Ok(vault.into_keys().collect())
}

pub fn forget(root: &Path, profile: &str, id: &str) -> Result<(), String> {
    if ids(root, profile)?.contains(id) {
        storage::update(root, &vault_name(profile), |vault: &mut Vault| {
            vault.remove(id);
            Ok(())
        })?;
    }
    Ok(())
}

pub fn forget_profile(root: &Path, profile: &str) -> Result<(), String> {
    storage::remove(root, &vault_name(profile))
}
