//! Who flew: pilot details and the rule that decides when two are the same
//! person. Storage is in `pilot_store.rs`.

use chrono::NaiveDate;
use serde::{Deserialize, Serialize};

pub const MAX_FIELD_CHARS: usize = 200;
const MAX_NOTES_CHARS: usize = 2000;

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

/// What the pilot flies under.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PilotType {
    Part107,
    CoaCow,
    Other,
}

impl PilotType {
    const ALL: [Self; 3] = [Self::Part107, Self::CoaCow, Self::Other];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Part107 => "part107",
            Self::CoaCow => "coa_cow",
            Self::Other => "other",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|kind| kind.as_str() == name)
    }
}

/// What a user recorded about a pilot. Personal, so it is only part of the
/// pilot list: flights, and with them exports and reports, never carry it.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PilotCredentials {
    #[serde(rename = "type")]
    pub kind: Option<PilotType>,
    pub license_number: String,
    pub issued_on: Option<NaiveDate>,
    /// The last day it is valid, or by when it has to be renewed.
    pub expires_on: Option<NaiveDate>,
    pub notes: String,
}

impl PilotCredentials {
    pub fn validated(&self) -> Result<Self, &'static str> {
        let credentials = Self {
            kind: self.kind,
            license_number: clean(&self.license_number),
            issued_on: self.issued_on,
            expires_on: self.expires_on,
            notes: self.notes.trim().to_owned(),
        };
        if credentials.license_number.chars().count() > MAX_FIELD_CHARS {
            return Err("each field can have up to 200 characters");
        }
        if credentials.notes.chars().count() > MAX_NOTES_CHARS {
            return Err("notes can have up to 2000 characters");
        }
        if matches!((self.issued_on, self.expires_on), (Some(from), Some(to)) if to < from) {
            return Err("the expiry date is before the issue date");
        }
        Ok(credentials)
    }

    /// These credentials, with blanks filled in from `other`.
    pub fn or(self, other: Self) -> Self {
        let filled = |own: String, other: String| if own.is_empty() { other } else { own };
        Self {
            kind: self.kind.or(other.kind),
            license_number: filled(self.license_number, other.license_number),
            issued_on: self.issued_on.or(other.issued_on),
            expires_on: self.expires_on.or(other.expires_on),
            notes: filled(self.notes, other.notes),
        }
    }
}

/// Body for adding or correcting a pilot.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct PilotEdit {
    #[serde(flatten)]
    pub details: PilotDetails,
    /// Left out: a new pilot has none, a listed pilot keeps the current ones.
    #[serde(default)]
    pub credentials: Option<PilotCredentials>,
}

/// What importing one row of a pilot file does, or why it cannot be imported.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", tag = "result", content = "reason")]
pub enum PilotImportRow {
    Added,
    Updated,
    Unchanged,
    /// The same pilot as this earlier row, counted from 0.
    Repeats(usize),
    Invalid(&'static str),
}

impl PilotImportRow {
    pub fn is_problem(&self) -> bool {
        matches!(self, Self::Repeats(_) | Self::Invalid(_))
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PilotListEntry {
    #[serde(flatten)]
    pub pilot: Pilot,
    pub credentials: PilotCredentials,
    /// Flights they flew.
    pub flight_count: i64,
    /// Flights they were in the crew of.
    pub crew_count: i64,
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
    fn credentials_are_checked_and_filled_in() {
        for kind in PilotType::ALL {
            assert_eq!(json!(kind), kind.as_str());
            assert_eq!(PilotType::from_name(kind.as_str()), Some(kind));
        }
        let of = |kind, license: &str, notes: &str| PilotCredentials {
            kind,
            license_number: license.into(),
            notes: notes.into(),
            ..Default::default()
        };
        let typed = of(Some(PilotType::Part107), "  AB  12 ", " line 1\nline 2 ");
        let stored = of(Some(PilotType::Part107), "AB 12", "line 1\nline 2");
        assert_eq!(typed.validated().unwrap(), stored);
        assert!(of(None, &"x".repeat(201), "").validated().is_err());
        assert!(of(None, "", &"x".repeat(2001)).validated().is_err());
        assert_eq!(
            of(None, "own", "").or(of(Some(PilotType::Other), "other", "n")),
            of(Some(PilotType::Other), "own", "n")
        );
    }

    #[test]
    fn a_license_cannot_expire_before_it_was_issued() {
        let of = |issued: &str, expires: &str| -> PilotCredentials {
            serde_json::from_value(json!({"issuedOn": issued, "expiresOn": expires})).unwrap()
        };
        assert!(of("2025-05-01", "2025-05-01").validated().is_ok());
        assert!(of("2025-05-02", "2025-05-01").validated().is_err());
        let only_expiry: PilotCredentials =
            serde_json::from_value(json!({"expiresOn": "2025-05-01"})).unwrap();
        assert_eq!(
            of("2024-01-01", "2024-02-01").or(only_expiry.clone()),
            of("2024-01-01", "2024-02-01")
        );
        assert_eq!(
            only_expiry.or(of("2024-01-01", "2024-02-01")),
            of("2024-01-01", "2025-05-01")
        );
    }

    #[test]
    fn typed_details_need_a_name_or_an_id() {
        assert!(pilot("County", " ", "").validated().is_err());
        assert!(pilot("", "", "7").validated().is_ok());
        assert!(pilot("", &"x".repeat(201), "").validated().is_err());
    }
}
