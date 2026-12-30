//! The outcome of importing one row of a list, such as pilots or equipment.

use serde::Serialize;

/// What importing the row does, or why it cannot be imported.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", tag = "result", content = "reason")]
pub enum ImportRow {
    Added,
    Updated,
    Unchanged,
    /// The same entry as this earlier row, counted from 0.
    Repeats(usize),
    Invalid(&'static str),
}

impl ImportRow {
    pub fn is_problem(&self) -> bool {
        matches!(self, Self::Repeats(_) | Self::Invalid(_))
    }
}
