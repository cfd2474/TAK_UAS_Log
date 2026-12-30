//! Fleet equipment: aircraft, batteries, payloads and controllers. Storage is in
//! `equipment_store.rs`.

use chrono::NaiveDate;
use serde::{Deserialize, Serialize};

use crate::pilots::{clean, MAX_FIELD_CHARS};

const MAX_NOTES_CHARS: usize = 2_000;

/// The app marks retired equipment with this text in its display name.
const RETIRED_MARK: &str = "[X]";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum EquipmentType {
    Aircraft,
    Battery,
    Payload,
    Controller,
}

impl EquipmentType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Aircraft => "aircraft",
            Self::Battery => "battery",
            Self::Payload => "payload",
            Self::Controller => "controller",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        [
            Self::Aircraft,
            Self::Battery,
            Self::Payload,
            Self::Controller,
        ]
        .into_iter()
        .find(|kind| kind.as_str() == name)
    }
}

/// Which item: serials are only unique within a type.
#[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub struct EquipmentKey {
    #[serde(rename = "type")]
    pub kind: EquipmentType,
    pub serial: String,
}

impl EquipmentKey {
    /// Serials are stored in upper case, like the names and maintenance logs.
    pub fn validated(&self) -> Result<Self, &'static str> {
        let serial = self.serial.trim().to_uppercase();
        if serial.is_empty() {
            return Err("enter a serial number");
        }
        if serial.chars().count() > MAX_FIELD_CHARS {
            return Err("the serial number can have up to 200 characters");
        }
        Ok(Self {
            kind: self.kind,
            serial,
        })
    }
}

/// What a user recorded about an item. Blank means not set.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct EquipmentDetails {
    pub name: String,
    pub model: String,
    pub agency: String,
    pub notes: String,
    pub retired: bool,
    /// FAA registration number. Aircraft only, like its expiry.
    pub registration: String,
    /// The last day the registration is valid.
    pub registration_expires_on: Option<NaiveDate>,
}

impl EquipmentDetails {
    pub fn validated(&self, kind: EquipmentType) -> Result<Self, &'static str> {
        let (name, marked) = split_display_name(&self.name);
        let details = Self {
            name,
            model: clean(&self.model),
            agency: clean(&self.agency),
            notes: self.notes.trim().to_owned(),
            retired: self.retired || marked,
            registration: clean(&self.registration).to_uppercase(),
            registration_expires_on: self.registration_expires_on,
        };
        let registered =
            !details.registration.is_empty() || details.registration_expires_on.is_some();
        if registered && kind != EquipmentType::Aircraft {
            return Err("only aircraft have a registration");
        }
        let fields = [
            &details.name,
            &details.model,
            &details.agency,
            &details.registration,
        ];
        if fields.iter().any(|f| f.chars().count() > MAX_FIELD_CHARS) {
            return Err("each field can have up to 200 characters");
        }
        if details.notes.chars().count() > MAX_NOTES_CHARS {
            return Err("notes can have up to 2000 characters");
        }
        Ok(details)
    }

    /// These details, with `other` where they are blank.
    pub fn or(self, other: Self) -> Self {
        let filled = |own: String, other: String| if own.is_empty() { other } else { own };
        Self {
            name: filled(self.name, other.name),
            model: filled(self.model, other.model),
            agency: filled(self.agency, other.agency),
            notes: filled(self.notes, other.notes),
            retired: self.retired || other.retired,
            registration: filled(self.registration, other.registration),
            registration_expires_on: self
                .registration_expires_on
                .or(other.registration_expires_on),
        }
    }

    /// The name to store, with the mark if retired. Blank for no name.
    pub fn display_name(&self, serial: &str) -> String {
        match (self.retired, self.name.as_str()) {
            (false, name) => name.to_owned(),
            (true, "") => format!("{serial} {RETIRED_MARK}"),
            (true, name) => format!("{name} {RETIRED_MARK}"),
        }
    }

    /// Take the name and retired state from a stored display name.
    pub fn read_display_name(&mut self, stored: &str, serial: &str) {
        let (name, retired) = split_display_name(stored);
        self.name = if retired && name == serial {
            String::new()
        } else {
            name
        };
        self.retired = retired;
    }
}

fn split_display_name(stored: &str) -> (String, bool) {
    let retired = stored.contains(RETIRED_MARK);
    (clean(&stored.replace(RETIRED_MARK, " ")), retired)
}

#[derive(Debug, Deserialize)]
pub struct NewEquipment {
    #[serde(flatten)]
    pub key: EquipmentKey,
    #[serde(flatten)]
    pub details: EquipmentDetails,
}

/// One item, whether added by hand, found in flights, or both. Detected values
/// apply where the user left the recorded one blank.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Equipment {
    #[serde(flatten)]
    pub key: EquipmentKey,
    #[serde(flatten)]
    pub details: EquipmentDetails,
    /// Model in the latest flight log that has one.
    pub detected_model: Option<String>,
    /// Agency of the first pilot with an agency who flew it.
    pub detected_agency: Option<String>,
    /// For payloads found in logs: `camera`, `gimbal` and so on.
    pub component: Option<String>,
    /// Oldest flight first.
    pub flight_ids: Vec<i64>,
}

impl Equipment {
    pub fn new(key: EquipmentKey) -> Self {
        Self {
            key,
            details: EquipmentDetails::default(),
            detected_model: None,
            detected_agency: None,
            component: None,
            flight_ids: Vec::new(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn retired_state_round_trips_through_the_display_name() {
        let cases = [
            ("Spare", true, "Spare [X]"),
            ("", true, "S1 [X]"),
            ("Spare", false, "Spare"),
            ("", false, ""),
        ];
        for (name, retired, stored) in cases {
            let details = EquipmentDetails {
                name: name.into(),
                retired,
                ..Default::default()
            };
            assert_eq!(details.display_name("S1"), stored);
            let mut read = EquipmentDetails::default();
            read.read_display_name(stored, "S1");
            assert_eq!(read, details);
        }
    }

    #[test]
    fn typed_details_are_cleaned_and_checked() {
        let typed = EquipmentDetails {
            name: " [X]  Old   one ".into(),
            notes: " line 1\nline 2 ".into(),
            ..Default::default()
        };
        let details = typed.validated(EquipmentType::Battery).unwrap();
        assert_eq!((details.name.as_str(), details.retired), ("Old one", true));
        assert_eq!(details.notes, "line 1\nline 2");
        let long = |model: usize, notes: usize| EquipmentDetails {
            model: "é".repeat(model),
            notes: "é".repeat(notes),
            ..Default::default()
        };
        let valid = |details: EquipmentDetails| details.validated(EquipmentType::Battery).is_ok();
        assert!(valid(long(200, 2_000)));
        assert!(!valid(long(201, 0)));
        assert!(!valid(long(0, 2_001)));

        let key = |serial: &str| EquipmentKey {
            kind: EquipmentType::Payload,
            serial: serial.into(),
        };
        assert_eq!(key(" ab1 ").validated().unwrap().serial, "AB1");
        assert!(key("  ").validated().is_err());
    }

    #[test]
    fn only_aircraft_have_a_registration() {
        let numbered = EquipmentDetails {
            registration: " fa3abc  1234 ".into(),
            ..Default::default()
        };
        let dated = EquipmentDetails {
            registration_expires_on: NaiveDate::from_ymd_opt(2027, 5, 1),
            ..Default::default()
        };
        let aircraft = numbered.validated(EquipmentType::Aircraft).unwrap();
        assert_eq!(aircraft.registration, "FA3ABC 1234");
        assert!(dated.validated(EquipmentType::Aircraft).is_ok());
        for details in [numbered, dated] {
            assert!(details.validated(EquipmentType::Battery).is_err());
        }
    }
}
