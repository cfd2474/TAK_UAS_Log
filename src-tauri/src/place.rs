//! Names the place of a flight from the GeoNames list inside the program, so no position is sent anywhere.

use std::sync::OnceLock;

use reverse_geocoder::ReverseGeocoder;
use serde::{Deserialize, Serialize};

use crate::parser::LogParser;

const EARTH_RADIUS_KM: f64 = 6371.0;
/// Further from the nearest town, its name would mislead.
const MAX_TOWN_KM: f64 = 30.0;
/// Further out, such as over the open sea, not even the region says anything.
const MAX_REGION_KM: f64 = 200.0;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Place {
    /// The nearest town.
    pub city: Option<String>,
    /// State or province.
    pub region: Option<String>,
    pub country: Option<String>,
}

/// Loading the list takes a moment, so it is done once.
pub fn geocoder() -> &'static ReverseGeocoder {
    static GEOCODER: OnceLock<ReverseGeocoder> = OnceLock::new();
    GEOCODER.get_or_init(ReverseGeocoder::new)
}

pub fn place_near(lat: f64, lon: f64) -> Option<Place> {
    let valid = lat.abs() <= 90.0 && lon.abs() <= 180.0;
    // Logs without a position often have zeros.
    if !valid || (lat.abs() < 0.001 && lon.abs() < 0.001) {
        return None;
    }
    let nearest = geocoder().search((lat, lon));
    // The distance is squared and on a sphere with radius 1.
    let km = nearest.distance.sqrt() * EARTH_RADIUS_KM;
    if km > MAX_REGION_KM {
        return None;
    }
    let text = |value: &str| (!value.is_empty()).then(|| value.to_string());
    Some(Place {
        city: text(&nearest.record.name).filter(|_| km <= MAX_TOWN_KM),
        region: text(&nearest.record.admin1),
        country: LogParser::country_from_cc(&nearest.record.cc).map(str::to_string),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_the_nearest_town_only_when_it_is_near() {
        let named = |lat, lon| {
            place_near(lat, lon).map(|place| (place.city, place.region, place.country))
        };
        let some = |value: &str| Some(value.to_string());
        assert_eq!(
            named(39.7392, -104.9848),
            Some((some("Denver"), some("Colorado"), some("United States")))
        );
        // Black Rock Desert, Nevada: the next town is far away.
        assert_eq!(
            named(41.2, -118.9),
            Some((None, some("Nevada"), some("United States")))
        );
        // Middle of the Pacific, no position, and values that are no position.
        for (lat, lon) in [(0.0, -140.0), (0.0, 0.0), (91.0, 0.0), (f64::NAN, 5.0)] {
            assert_eq!(named(lat, lon), None);
        }
    }
}
