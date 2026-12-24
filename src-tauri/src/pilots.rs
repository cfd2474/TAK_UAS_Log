//! Who flew: pilot details and the rule that decides when two are the same
//! person. Storage is in `pilot_store.rs`.

use serde::{Deserialize, Serialize};

pub const MAX_FIELD_CHARS: usize = 200;

/// Agency, name and ID as recorded with a flight or typed by a user.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PilotDetails {
    pub name: String,
    /// Certificate, badge or call number.
    pub pilot_id: String,
    pub agency: String,
}

/// A pilot in a profile's pilot list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Pilot {
    /// Record ID. Not the pilot's own ID, which is `pilot_id`.
    pub id: String,
    #[serde(flatten)]
    pub details: PilotDetails,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PilotListEntry {
    #[serde(flatten)]
    pub pilot: Pilot,
    pub flight_count: i64,
}

pub(crate) fn clean(value: &str) -> String {
    value.split_whitespace().collect::<Vec<_>>().join(" ")
}

impl PilotDetails {
    /// Read the `pilot` object of a flight log. Bad pilot data never fails an
    /// import, because the flight itself is still worth keeping.
    pub fn from_log(value: &serde_json::Value) -> Option<Self> {
        let object = value.as_object()?;
        let text = |key: &str| {
            let raw = match object.get(key) {
                Some(serde_json::Value::String(text)) => text.clone(),
                Some(serde_json::Value::Number(number)) => number.to_string(),
                _ => String::new(),
            };
            clean(&raw).chars().take(MAX_FIELD_CHARS).collect()
        };
        let details = Self {
            name: text("name"),
            pilot_id: text("pilot_id"),
            agency: text("agency"),
        };
        (details != Self::default()).then_some(details)
    }

    /// Clean up and check details typed by a user.
    pub fn validated(&self) -> Result<Self, &'static str> {
        let details = Self {
            name: clean(&self.name),
            pilot_id: clean(&self.pilot_id),
            agency: clean(&self.agency),
        };
        if details.name.is_empty() && details.pilot_id.is_empty() {
            return Err("enter a name or a pilot ID");
        }
        let fields = [&details.name, &details.pilot_id, &details.agency];
        if fields.iter().any(|f| f.chars().count() > MAX_FIELD_CHARS) {
            return Err("each field can have up to 200 characters");
        }
        Ok(details)
    }

    /// The same ID within an agency, or with no ID the same name within an
    /// agency, ignoring case. The flight app uses this rule too; keep them equal.
    pub fn same_pilot(&self, other: &Self) -> bool {
        let same = |a: &str, b: &str| a.to_lowercase() == b.to_lowercase();
        if !same(&self.agency, &other.agency) {
            return false;
        }
        if self.pilot_id.is_empty() && other.pilot_id.is_empty() {
            same(&self.name, &other.name)
        } else {
            same(&self.pilot_id, &other.pilot_id)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn pilot(agency: &str, name: &str, id: &str) -> PilotDetails {
        PilotDetails {
            name: name.into(),
            pilot_id: id.into(),
            agency: agency.into(),
        }
    }

    #[test]
    fn matches_like_the_flight_app() {
        let jane = pilot("County", "Jane Doe", "107-1");
        assert!(jane.same_pilot(&pilot("COUNTY", "J. Doe", "107-1")));
        assert!(!jane.same_pilot(&pilot("City", "Jane Doe", "107-1")));
        assert!(!jane.same_pilot(&pilot("County", "Jane Doe", "107-2")));
        assert!(!jane.same_pilot(&pilot("County", "Jane Doe", "")));
        assert!(pilot("City", "Bob", "").same_pilot(&pilot("city", "BOB", "")));
        assert!(!pilot("City", "Bob", "").same_pilot(&pilot("City", "Rob", "")));
    }

    #[test]
    fn reads_log_data_without_ever_failing() {
        let read = |value| PilotDetails::from_log(&value);
        assert_eq!(
            read(json!({"name": " Jane\n Doe ", "pilot_id": 42, "agency": "County"})),
            Some(pilot("County", "Jane Doe", "42"))
        );
        for empty in [
            json!(null),
            json!("Jane"),
            json!({}),
            json!({"name": " ", "pilot_id": null, "agency": []}),
        ] {
            assert_eq!(read(empty), None);
        }
        let long = read(json!({"name": "é".repeat(500)})).unwrap();
        assert_eq!(long.name.chars().count(), MAX_FIELD_CHARS);
    }

    #[test]
    fn typed_details_need_a_name_or_an_id() {
        assert!(pilot("County", " ", "").validated().is_err());
        assert!(pilot("", "", "7").validated().is_ok());
        assert!(pilot("", &"x".repeat(201), "").validated().is_err());
    }
}
