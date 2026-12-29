//! What a flight was for. Storage is in `mission_store.rs`.

use serde::{Deserialize, Serialize};

use crate::pilots::{clean, MAX_FIELD_CHARS};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Mission {
    Incident,
    Training,
    /// Anything else, in the user's own words.
    Other {
        text: String,
    },
}

impl Mission {
    pub fn validated(self) -> Result<Self, &'static str> {
        let Self::Other { text } = self else {
            return Ok(self);
        };
        let text = clean(&text);
        if text.is_empty() {
            return Err("enter the mission type");
        }
        if text.chars().count() > MAX_FIELD_CHARS {
            return Err("the mission type can have up to 200 characters");
        }
        Ok(Self::Other { text })
    }
}
