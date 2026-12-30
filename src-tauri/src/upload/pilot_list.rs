//! The profile's pilots as a CSV file, for choosing the pilot in a flight app.
//! It has names, agencies and pilot IDs only: no licenses, dates or notes.

use axum::{
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
};
use sha2::{Digest, Sha256};

use crate::pilots::PilotDetails;

/// Titles that the pilot imports of this app and of TAKPilot2 read too.
const TITLES: &str = "Name,Agency,Pilot ID\r\n";

fn cell(text: &str) -> String {
    if text.contains(['"', ',', '\r', '\n']) {
        format!("\"{}\"", text.replace('"', "\"\""))
    } else {
        text.to_owned()
    }
}

/// One row per pilot, always in the same order.
fn csv(mut pilots: Vec<PilotDetails>) -> String {
    pilots.sort_by_cached_key(|pilot| {
        [&pilot.agency, &pilot.name, &pilot.pilot_id].map(|text| text.to_lowercase())
    });
    let rows = pilots.iter().map(|pilot| {
        [&pilot.name, &pilot.agency, &pilot.pilot_id]
            .map(|text| cell(text))
            .join(",")
            + "\r\n"
    });
    std::iter::once(TITLES.to_owned()).chain(rows).collect()
}

/// The list, or `304` without it when the device already has this version.
pub fn response(pilots: Vec<PilotDetails>, request: &HeaderMap) -> Response {
    let text = csv(pilots);
    let version = format!("{:x}", Sha256::digest(text.as_bytes()));
    let known = request
        .get(header::IF_NONE_MATCH)
        .and_then(|value| value.to_str().ok())
        // A proxy that compresses the answer marks the version with W/.
        .is_some_and(|value| value.contains(&format!("\"{version}\"")));
    let headers = [
        (header::ETAG, format!("\"{version}\"")),
        (header::CACHE_CONTROL, "private, no-cache".to_owned()),
    ];
    if known {
        return (StatusCode::NOT_MODIFIED, headers).into_response();
    }
    let file = [
        (header::CONTENT_TYPE, "text/csv; charset=utf-8"),
        (
            header::CONTENT_DISPOSITION,
            "attachment; filename=\"pilots.csv\"",
        ),
    ];
    (headers, file, text).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rows_are_quoted_and_in_a_fixed_order() {
        let pilot = |name: &str, agency: &str, id: &str| PilotDetails {
            name: name.into(),
            pilot_id: id.into(),
            agency: agency.into(),
        };
        let pilots = vec![
            pilot("Zoë \"Z\" Ruiz", "fire, North", "2"),
            pilot("Bob", "", ""),
            pilot("", "County", "7"),
            pilot("adam", "Fire, North", ""),
        ];
        let expected = "Name,Agency,Pilot ID\r\nBob,,\r\n,County,7\r\n\
             adam,\"Fire, North\",\r\n\"Zoë \"\"Z\"\" Ruiz\",\"fire, North\",2\r\n";
        assert_eq!(csv(pilots.clone()), expected);
        assert_eq!(csv(pilots.into_iter().rev().collect()), expected);
        assert_eq!(csv(Vec::new()), TITLES);
    }
}
