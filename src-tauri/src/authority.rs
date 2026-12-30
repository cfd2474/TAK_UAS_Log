//! The rules a flight was flown under. Storage is in `authority_store.rs`.

use serde::{Deserialize, Serialize};

use crate::pilots::{clean, MAX_FIELD_CHARS};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Authority {
    Part107,
    Part91,
    Coa,
    Cow,
    Sgi,
    /// Flown without one. A flight nobody has answered this for has no value.
    None,
    /// Anything else, in the user's own words.
    Other {
        text: String,
    },
}

impl Authority {
    pub fn validated(self) -> Result<Self, &'static str> {
        let Self::Other { text } = self else {
            return Ok(self);
        };
        let text = clean(&text);
        if text.is_empty() {
            return Err("enter the flight authority");
        }
        if text.chars().count() > MAX_FIELD_CHARS {
            return Err("the flight authority can have up to 200 characters");
        }
        Ok(Self::Other { text })
    }
}
