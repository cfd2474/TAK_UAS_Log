//! The result of a flight risk assessment (FRAT) done on the user's own form.
//! Storage is in `risk_store.rs`.

use serde::{Deserialize, Serialize};

use crate::pilots::{clean, MAX_FIELD_CHARS};

const MAX_SCORE: u32 = 1_000;
const MAX_NOTE_CHARS: usize = 2_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RiskLevel {
    Low,
    Medium,
    High,
}

/// The lowest scores that count as medium and as high.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
pub struct RiskLimits {
    medium: u32,
    high: u32,
}

impl RiskLimits {
    /// None for a setting that is missing, blank or makes no sense.
    pub fn from_setting(json: &str) -> Option<Self> {
        let limits: Self = serde_json::from_str(json).ok()?;
        (0 < limits.medium && limits.medium < limits.high).then_some(limits)
    }

    pub fn level(self, score: u32) -> RiskLevel {
        if score >= self.high {
            RiskLevel::High
        } else if score >= self.medium {
            RiskLevel::Medium
        } else {
            RiskLevel::Low
        }
    }
}

/// What a user enters.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RiskEntry {
    pub score: u32,
    /// What was done to lower the risk.
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub approved_by: String,
}

impl RiskEntry {
    pub fn validated(&self) -> Result<Self, &'static str> {
        let entry = Self {
            score: self.score,
            notes: self.notes.trim().to_owned(),
            approved_by: clean(&self.approved_by),
        };
        if entry.score > MAX_SCORE {
            return Err("the score can be up to 1000");
        }
        if entry.notes.chars().count() > MAX_NOTE_CHARS {
            return Err("the notes can have up to 2000 characters");
        }
        if entry.approved_by.chars().count() > MAX_FIELD_CHARS {
            return Err("the name can have up to 200 characters");
        }
        Ok(entry)
    }
}

/// What is kept with a flight.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Risk {
    #[serde(flatten)]
    pub entry: RiskEntry,
    /// By the limits that applied when the score was entered.
    pub level: Option<RiskLevel>,
    /// When the score was entered, in UTC milliseconds.
    pub scored_at: i64,
}

impl Risk {
    /// The level and time belong to the score, so they only change with it.
    /// A score without a level gets one as soon as there are limits.
    pub fn new(
        entry: RiskEntry,
        previous: Option<&Self>,
        limits: Option<RiskLimits>,
        now: i64,
    ) -> Self {
        let previous = previous.filter(|risk| risk.entry.score == entry.score);
        Self {
            level: previous
                .and_then(|risk| risk.level)
                .or_else(|| limits.map(|limits| limits.level(entry.score))),
            scored_at: previous.map_or(now, |risk| risk.scored_at),
            entry,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use RiskLevel::{High, Low, Medium};

    fn entry(score: u32, notes: &str) -> RiskEntry {
        RiskEntry {
            score,
            notes: notes.into(),
            approved_by: String::new(),
        }
    }

    #[test]
    fn limits_give_the_level() {
        let limits = RiskLimits::from_setting(r#"{"medium":20,"high":35}"#).unwrap();
        for (score, level) in [
            (0, Low),
            (19, Low),
            (20, Medium),
            (34, Medium),
            (35, High),
            (1_000, High),
        ] {
            assert_eq!(limits.level(score), level);
        }
        for bad in [
            "",
            "null",
            r#"{"medium":20}"#,
            r#"{"medium":0,"high":9}"#,
            r#"{"medium":9,"high":9}"#,
            r#"{"medium":-1,"high":9}"#,
        ] {
            assert_eq!(RiskLimits::from_setting(bad), None);
        }
    }

    #[test]
    fn level_and_time_only_change_with_the_score() {
        let strict = RiskLimits { medium: 1, high: 2 };
        let loose = RiskLimits {
            medium: 50,
            high: 60,
        };
        let unrated = Risk::new(entry(10, ""), None, None, 1);
        assert_eq!((unrated.level, unrated.scored_at), (None, 1));
        let rated = Risk::new(entry(10, ""), Some(&unrated), Some(loose), 2);
        assert_eq!((rated.level, rated.scored_at), (Some(Low), 1));
        let noted = Risk::new(entry(10, "Spotter added"), Some(&rated), Some(strict), 3);
        assert_eq!((noted.level, noted.scored_at), (Some(Low), 1));
        let changed = Risk::new(entry(11, ""), Some(&noted), Some(strict), 4);
        assert_eq!((changed.level, changed.scored_at), (Some(High), 4));
        let without = Risk::new(entry(12, ""), Some(&changed), None, 5);
        assert_eq!((without.level, without.scored_at), (None, 5));
    }
}
