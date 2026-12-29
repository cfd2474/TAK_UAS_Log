//! Who helped with a flight besides the pilot. Storage is in `crew_store.rs`.

use serde::{Deserialize, Serialize};

use crate::pilots::{clean, Pilot, MAX_FIELD_CHARS};

const MAX_MEMBERS: usize = 50;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CrewRole {
    VisualObserver,
    PayloadOperator,
    Instructor,
    Other,
}

/// A crew member as chosen by a user and as stored: someone from the pilot
/// list, or a typed name.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CrewEntry {
    pub role: CrewRole,
    /// Record ID in the pilot list.
    #[serde(default)]
    pub pilot: Option<String>,
    /// Only for someone who is not in the pilot list.
    #[serde(default)]
    pub name: String,
}

/// A crew member as shown with a flight.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CrewMember {
    pub role: CrewRole,
    pub pilot: Option<Pilot>,
    pub name: String,
}

impl CrewEntry {
    fn same_person(&self, other: &Self) -> bool {
        self.pilot == other.pilot && self.name.to_lowercase() == other.name.to_lowercase()
    }
}

/// Clean up and check a crew typed by a user.
pub fn validated(crew: &[CrewEntry]) -> Result<Vec<CrewEntry>, &'static str> {
    if crew.len() > MAX_MEMBERS {
        return Err("a flight can have up to 50 crew members");
    }
    let mut checked: Vec<CrewEntry> = Vec::with_capacity(crew.len());
    for entry in crew {
        let name = match entry.pilot {
            Some(_) => String::new(),
            None => clean(&entry.name),
        };
        if entry.pilot.is_none() && name.is_empty() {
            return Err("choose a pilot or enter a name");
        }
        if name.chars().count() > MAX_FIELD_CHARS {
            return Err("each name can have up to 200 characters");
        }
        let entry = CrewEntry {
            name,
            ..entry.clone()
        };
        if checked.iter().any(|other| other.same_person(&entry)) {
            return Err("the same person is listed twice");
        }
        checked.push(entry);
    }
    Ok(checked)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_crew_is_cleaned_and_checked() {
        let check = |value| {
            validated(&serde_json::from_value::<Vec<CrewEntry>>(value).unwrap())
                .map(|crew| json!(crew))
        };
        assert_eq!(
            check(json!([
                {"role": "visualObserver", "name": "  Ann   Lee "},
                {"role": "instructor", "pilot": "p1", "name": "ignored"},
            ])),
            Ok(json!([
                {"role": "visualObserver", "pilot": null, "name": "Ann Lee"},
                {"role": "instructor", "pilot": "p1", "name": ""},
            ]))
        );
        assert_eq!(check(json!([])), Ok(json!([])));
        let many: Vec<_> = (0..51)
            .map(|n| json!({"role": "other", "name": n.to_string()}))
            .collect();
        for bad in [
            json!([{"role": "other", "name": " "}]),
            json!([{"role": "other", "name": "é".repeat(201)}]),
            json!([{"role": "other", "name": "Ann"}, {"role": "instructor", "name": "ANN"}]),
            json!([{"role": "other", "pilot": "p1"}, {"role": "instructor", "pilot": "p1"}]),
            json!(many),
        ] {
            assert!(check(bad).is_err());
        }
        assert!(serde_json::from_value::<CrewEntry>(json!({"role": "cook", "name": "A"})).is_err());
    }
}
