//! Alerts someone has dealt with. The web app works out the alerts; the server
//! only keeps which of them were dismissed. Storage is in `alert_store.rs`.

use serde::{Deserialize, Serialize};

use crate::equipment::EquipmentKey;
use crate::pilots::{clean, MAX_FIELD_CHARS};

const MAX_TEXT_CHARS: usize = 2_000;
const MAX_TARGETS: usize = 200;

/// A finding about one item in one flight, such as a warning with a DJI code.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AlertTarget {
    /// Null while the flight is deleted.
    pub flight_id: Option<i64>,
    #[serde(flatten)]
    pub key: EquipmentKey,
    /// The web app's name for the finding, the same in every flight.
    pub finding: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RecordKind {
    Defect,
    Maintenance,
}

impl RecordKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Defect => "defect",
            Self::Maintenance => "maintenance",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        [Self::Defect, Self::Maintenance]
            .into_iter()
            .find(|kind| kind.as_str() == name)
    }
}

/// The entry an alert was turned into. It may have been deleted since.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AlertRecord {
    pub kind: RecordKind,
    pub id: String,
}

/// An alert to dismiss. It can stand for the same finding in several flights.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewDismissal {
    /// What the alert said.
    pub title: String,
    #[serde(default)]
    pub note: String,
    /// Who dismissed it, as typed. Blank means not given.
    #[serde(default)]
    pub author: String,
    pub targets: Vec<AlertTarget>,
    /// Null when it was only dismissed.
    #[serde(default)]
    pub record: Option<AlertRecord>,
    /// Whether its flights show the alert from now on, see `KeptAlert`.
    #[serde(default)]
    pub keep_on_flight: bool,
}

impl NewDismissal {
    pub fn validated(&self) -> Result<Self, &'static str> {
        let title = self.title.trim().to_owned();
        let note = self.note.trim().to_owned();
        let author = clean(&self.author);
        if title.is_empty() || title.chars().count() > MAX_TEXT_CHARS {
            return Err("the text of the alert is missing or too long");
        }
        if note.chars().count() > MAX_TEXT_CHARS {
            return Err("the note can have up to 2000 characters");
        }
        if author.chars().count() > MAX_FIELD_CHARS {
            return Err("the name can have up to 200 characters");
        }
        if self.targets.is_empty() || self.targets.len() > MAX_TARGETS {
            return Err("it has to be about 1 to 200 findings");
        }
        let target = |target: &AlertTarget| {
            let finding = target.finding.trim().to_owned();
            if finding.is_empty() || finding.chars().count() > MAX_FIELD_CHARS {
                return Err("the name of a finding is missing or too long");
            }
            if target.flight_id.is_none() {
                return Err("every finding needs its flight");
            }
            let key = target.key.validated()?;
            Ok(AlertTarget {
                key,
                finding,
                ..target.clone()
            })
        };
        Ok(Self {
            title,
            note,
            author,
            targets: self.targets.iter().map(target).collect::<Result<_, _>>()?,
            record: self.record.clone(),
            keep_on_flight: self.keep_on_flight,
        })
    }
}

/// A dismissed alert that its flight keeps showing until the dismissal is undone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeptAlert {
    /// Of the dismissal.
    pub id: String,
    pub title: String,
    pub note: String,
    pub author: String,
    /// UTC milliseconds.
    pub kept_at: i64,
    /// What it is about in this flight.
    pub items: Vec<EquipmentKey>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Dismissal {
    pub id: String,
    /// UTC milliseconds.
    pub dismissed_at: i64,
    #[serde(flatten)]
    pub details: NewDismissal,
}
