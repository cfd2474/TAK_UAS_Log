//! Defects of fleet equipment: what is wrong with an item and what was done
//! about it. Storage is in `defect_store.rs`.

use chrono::NaiveDate;
use serde::{Deserialize, Serialize};

use crate::equipment::EquipmentKey;
use crate::pilots::{clean, MAX_FIELD_CHARS};

const MAX_NOTE_CHARS: usize = 2_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DefectStage {
    Reported,
    InRepair,
    TestFlight,
    Closed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DefectSeverity {
    Minor,
    Major,
    /// The item must not fly until the defect is closed.
    Grounded,
}

impl DefectStage {
    const ALL: [Self; 4] = [
        Self::Reported,
        Self::InRepair,
        Self::TestFlight,
        Self::Closed,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Reported => "reported",
            Self::InRepair => "inRepair",
            Self::TestFlight => "testFlight",
            Self::Closed => "closed",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|stage| stage.as_str() == name)
    }
}

impl DefectSeverity {
    const ALL: [Self; 3] = [Self::Minor, Self::Major, Self::Grounded];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Minor => "minor",
            Self::Major => "major",
            Self::Grounded => "grounded",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|level| level.as_str() == name)
    }
}

/// What can be corrected afterwards. The history cannot.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DefectDetails {
    pub title: String,
    pub occurred_on: NaiveDate,
    /// The flight it was noticed in.
    #[serde(default)]
    pub flight_id: Option<i64>,
}

impl DefectDetails {
    pub fn validated(&self) -> Result<Self, &'static str> {
        let title = clean(&self.title);
        if title.is_empty() {
            return Err("enter what is wrong");
        }
        if title.chars().count() > MAX_FIELD_CHARS {
            return Err("the title can have up to 200 characters");
        }
        Ok(Self {
            title,
            ..self.clone()
        })
    }
}

/// One entry in a defect's history: how things stand from then on.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DefectUpdate {
    pub stage: DefectStage,
    pub severity: DefectSeverity,
    #[serde(default)]
    pub note: String,
    /// Who wrote it, as typed. Blank means not given.
    #[serde(default)]
    pub author: String,
}

impl DefectUpdate {
    pub fn validated(&self) -> Result<Self, &'static str> {
        let update = Self {
            note: self.note.trim().to_owned(),
            author: clean(&self.author),
            ..self.clone()
        };
        if update.note.chars().count() > MAX_NOTE_CHARS {
            return Err("the note can have up to 2000 characters");
        }
        if update.author.chars().count() > MAX_FIELD_CHARS {
            return Err("the name can have up to 200 characters");
        }
        Ok(update)
    }

    /// Whether this says anything that `previous` did not.
    pub fn is_news_after(&self, previous: &Self) -> bool {
        !self.note.is_empty() || self.stage != previous.stage || self.severity != previous.severity
    }
}

#[derive(Debug, Deserialize)]
pub struct NewDefect {
    #[serde(flatten)]
    pub key: EquipmentKey,
    #[serde(flatten)]
    pub details: DefectDetails,
    #[serde(flatten)]
    pub report: DefectUpdate,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DefectEvent {
    /// UTC milliseconds.
    pub recorded_at: i64,
    #[serde(flatten)]
    pub update: DefectUpdate,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Defect {
    pub id: String,
    #[serde(flatten)]
    pub key: EquipmentKey,
    #[serde(flatten)]
    pub details: DefectDetails,
    /// Oldest first, never empty. The last one is how things stand.
    pub events: Vec<DefectEvent>,
}
