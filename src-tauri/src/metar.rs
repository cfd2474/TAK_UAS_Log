//! Airport weather reports (METAR): what is kept of one, and which one fits a flight.

use chrono::{DateTime, Duration, NaiveDateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

/// Farther stations say little about the weather at the takeoff site.
pub const MAX_DISTANCE_M: f64 = 50_000.0;
/// Largest time between the report and takeoff.
pub const WINDOW: Duration = Duration::minutes(60);
const EARTH_RADIUS_M: f64 = 6_371_000.0;
const HPA_PER_INHG: f64 = 33.8639;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudLayer {
    /// FEW, SCT, BKN, OVC or VV, as in the report.
    pub cover: String,
    /// Above the station.
    pub base_ft: Option<f64>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Metar {
    pub station: String,
    pub name: String,
    /// From the takeoff point.
    pub distance_m: f64,
    pub observed_at: DateTime<Utc>,
    /// The report as it was issued.
    pub raw: String,
    pub temperature_c: Option<f64>,
    pub dew_point_c: Option<f64>,
    /// None when calm, variable or not reported.
    pub wind_direction_deg: Option<f64>,
    pub wind_variable: bool,
    pub wind_speed_kt: Option<f64>,
    pub wind_gust_kt: Option<f64>,
    pub visibility_miles: Option<f64>,
    /// The visibility is at least the given one.
    pub visibility_or_more: bool,
    pub pressure_hpa: Option<f64>,
    /// Codes such as "-RA BR".
    pub weather: Option<String>,
    pub clouds: Vec<CloudLayer>,
    /// VFR, MVFR, IFR or LIFR.
    pub flight_category: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Place {
    pub lat: f64,
    pub lon: f64,
}

impl Place {
    fn distance_m(self, other: Place) -> f64 {
        let (a, b) = (self.lat.to_radians(), other.lat.to_radians());
        let half_lat = ((b - a) / 2.0).sin();
        let half_lon = ((other.lon - self.lon).to_radians() / 2.0).sin();
        let h = half_lat * half_lat + a.cos() * b.cos() * half_lon * half_lon;
        2.0 * EARTH_RADIUS_M * h.sqrt().min(1.0).asin()
    }

    /// "south,west,north,east" of a box that contains everything within
    /// [`MAX_DISTANCE_M`]. Its edges are rounded outwards to 0.1 degrees, so
    /// it does not give away the exact place.
    pub fn rough_box(self) -> String {
        let lat_reach = (MAX_DISTANCE_M / EARTH_RADIUS_M).to_degrees();
        let widest = (self.lat.abs() + lat_reach).min(89.0).to_radians().cos();
        let lon_reach = lat_reach / widest;
        let down = |value: f64| (value * 10.0).floor() / 10.0;
        let up = |value: f64| (value * 10.0).ceil() / 10.0;
        format!(
            "{:.1},{:.1},{:.1},{:.1}",
            down(self.lat - lat_reach).max(-90.0),
            down(self.lon - lon_reach).max(-180.0),
            up(self.lat + lat_reach).min(90.0),
            up(self.lon + lon_reach).min(180.0),
        )
    }
}

/// The nearest station that reported around takeoff, and its report closest to it.
pub fn best(reports: Vec<Metar>, takeoff: DateTime<Utc>) -> Option<Metar> {
    let gap = |report: &Metar| (report.observed_at - takeoff).abs();
    reports
        .into_iter()
        .filter(|report| report.distance_m <= MAX_DISTANCE_M && gap(report) <= WINDOW)
        .min_by(|a, b| {
            let by_distance = a.distance_m.total_cmp(&b.distance_m);
            by_distance.then_with(|| gap(a).cmp(&gap(b)))
        })
}

fn is_ceiling(cover: &str) -> bool {
    matches!(cover, "BKN" | "OVC" | "OVX" | "VV")
}

/// The usual US limits. None when the report does not say enough.
fn flight_category(visibility: Option<f64>, clouds: &[CloudLayer], raw: &str) -> Option<String> {
    let visibility = visibility?;
    let says_clear = raw
        .split_whitespace()
        .any(|word| matches!(word, "CLR" | "SKC" | "NSC" | "NCD" | "CAVOK"));
    if clouds.is_empty() && !says_clear {
        return None;
    }
    let mut ceiling = f64::INFINITY;
    for layer in clouds.iter().filter(|layer| is_ceiling(&layer.cover)) {
        ceiling = ceiling.min(layer.base_ft?);
    }
    let category = if ceiling < 500.0 || visibility < 1.0 {
        "LIFR"
    } else if ceiling < 1_000.0 || visibility < 3.0 {
        "IFR"
    } else if ceiling <= 3_000.0 || visibility <= 5.0 {
        "MVFR"
    } else {
        "VFR"
    };
    Some(category.into())
}

/// Fills in what follows from the rest of the report.
fn completed(mut metar: Metar) -> Metar {
    // Remarks can repeat words that mean something else there.
    let body = metar.raw.split(" RMK").next().unwrap_or_default();
    let mut words = body.split_whitespace();
    metar.visibility_or_more = words.any(|word| matches!(word, "10SM" | "P6SM" | "9999" | "CAVOK"));
    metar.flight_category = flight_category(metar.visibility_miles, &metar.clouds, body);
    if metar.wind_speed_kt == Some(0.0) || metar.wind_variable {
        metar.wind_direction_deg = None;
    }
    metar
}

fn text(value: &Value, key: &str) -> Option<String> {
    let text = value[key].as_str()?.trim();
    (!text.is_empty()).then(|| text.to_string())
}

/// The service writes some numbers as text, such as "10+".
fn number(value: &Value, key: &str) -> Option<f64> {
    let field = &value[key];
    let parsed = field
        .as_f64()
        .or_else(|| field.as_str()?.trim_end_matches('+').trim().parse().ok());
    parsed.filter(|number| number.is_finite())
}

fn place(value: &Value) -> Option<Place> {
    Some(Place {
        lat: number(value, "lat")?,
        lon: number(value, "lon")?,
    })
}

/// Reports as aviationweather.gov lists them. Unusable ones are left out.
pub fn from_service(list: &[Value], takeoff: Place) -> Vec<Metar> {
    list.iter()
        .filter_map(|item| {
            let clouds = item["clouds"].as_array().into_iter().flatten();
            Some(completed(Metar {
                station: text(item, "icaoId")?,
                name: text(item, "name").unwrap_or_default(),
                distance_m: takeoff.distance_m(place(item)?),
                observed_at: DateTime::from_timestamp(item["obsTime"].as_i64()?, 0)?,
                raw: text(item, "rawOb")?,
                temperature_c: number(item, "temp"),
                dew_point_c: number(item, "dewp"),
                wind_direction_deg: number(item, "wdir"),
                wind_variable: item["wdir"] == "VRB",
                wind_speed_kt: number(item, "wspd"),
                wind_gust_kt: number(item, "wgst"),
                visibility_miles: number(item, "visib"),
                visibility_or_more: false,
                pressure_hpa: number(item, "altim"),
                weather: text(item, "wxString"),
                clouds: clouds
                    .filter_map(|layer| {
                        Some(CloudLayer {
                            cover: text(layer, "cover")?,
                            base_ft: number(layer, "base"),
                        })
                    })
                    .collect(),
                flight_category: None,
            }))
        })
        .collect()
}

#[derive(Clone, Debug, PartialEq)]
pub struct Station {
    pub id: String,
    pub name: String,
    pub distance_m: f64,
}

impl Station {
    /// The archive drops the K of stations in the contiguous US.
    pub fn archive_id(&self) -> &str {
        match self.id.strip_prefix('K') {
            Some(rest) if self.id.len() == 4 => rest,
            _ => &self.id,
        }
    }
}

/// Stations near enough, nearest first.
pub fn stations(list: &[Value], takeoff: Place) -> Vec<Station> {
    let mut stations: Vec<Station> = list
        .iter()
        .filter(|item| match item["siteType"].as_array() {
            Some(kinds) => kinds.iter().any(|kind| kind == "METAR"),
            None => true,
        })
        .filter_map(|item| {
            Some(Station {
                id: text(item, "icaoId")?,
                name: text(item, "site").unwrap_or_default(),
                distance_m: takeoff.distance_m(place(item)?),
            })
        })
        .filter(|station| station.distance_m <= MAX_DISTANCE_M)
        .collect();
    stations.sort_by(|a, b| a.distance_m.total_cmp(&b.distance_m));
    stations
}

/// What to ask the archive for; [`from_archive`] reads these columns.
pub const ARCHIVE_COLUMNS: &str =
    "tmpc,dwpc,drct,sknt,gust,alti,vsby,skyc1,skyl1,skyc2,skyl2,skyc3,skyl3,skyc4,skyl4,wxcodes,metar";

/// Reports from the archive's CSV. None when the answer is something else.
pub fn from_archive(csv: &str, stations: &[Station]) -> Option<Vec<Metar>> {
    let mut lines = csv.lines().filter(|line| !line.starts_with('#'));
    let columns: HashMap<&str, usize> = lines
        .next()?
        .split(',')
        .enumerate()
        .map(|(index, name)| (name.trim(), index))
        .collect();
    if !["station", "valid", "metar"]
        .iter()
        .all(|name| columns.contains_key(name))
    {
        return None;
    }
    let reports = lines.filter_map(|line| {
        let cells: Vec<&str> = line.split(',').collect();
        let cell = |name: &str| {
            let text = cells.get(*columns.get(name)?)?.trim();
            (!text.is_empty()).then_some(text)
        };
        let number = |name: &str| cell(name)?.parse::<f64>().ok().filter(|n| n.is_finite());
        let id = cell("station")?;
        let station = stations.iter().find(|s| s.archive_id() == id)?;
        let valid = NaiveDateTime::parse_from_str(cell("valid")?, "%Y-%m-%d %H:%M").ok()?;
        let raw = cell("metar")?;
        let speed = number("sknt");
        Some(completed(Metar {
            station: station.id.clone(),
            name: station.name.clone(),
            distance_m: station.distance_m,
            observed_at: valid.and_utc(),
            raw: raw.to_string(),
            temperature_c: number("tmpc"),
            dew_point_c: number("dwpc"),
            wind_direction_deg: number("drct"),
            wind_variable: raw.split_whitespace().any(|word| word.starts_with("VRB")),
            wind_speed_kt: speed,
            wind_gust_kt: number("gust"),
            visibility_miles: number("vsby"),
            visibility_or_more: false,
            pressure_hpa: number("alti")
                .map(|inches| (inches * HPA_PER_INHG * 10.0).round() / 10.0),
            weather: cell("wxcodes").map(str::to_string),
            clouds: (1..=4)
                .filter_map(|layer| {
                    let cover = cell(&format!("skyc{layer}"))?;
                    matches!(cover, "FEW" | "SCT" | "BKN" | "OVC" | "VV").then(|| CloudLayer {
                        cover: cover.to_string(),
                        base_ft: number(&format!("skyl{layer}")),
                    })
                })
                .collect(),
            flight_category: None,
        }))
    });
    Some(reports.collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const HERE: Place = Place {
        lat: 40.0,
        lon: -105.0,
    };

    fn at(text: &str) -> DateTime<Utc> {
        text.parse().unwrap()
    }

    fn listed(id: &str, lat: f64, time: &str, raw: &str) -> Value {
        json!({
            "icaoId": id, "name": "Somewhere", "lat": lat, "lon": -105.0,
            "obsTime": at(time).timestamp(), "rawOb": raw, "temp": 6.5, "dewp": -17.6,
            "wdir": 20, "wspd": 3, "visib": "10+", "altim": 1023.8,
            "clouds": [{"cover": "BKN", "base": 2500}],
        })
    }

    #[test]
    fn the_nearest_station_wins_and_then_the_closest_time() {
        let raw = "METAR X 10SM BKN025";
        let list = [
            listed("FAR1", 40.4, "2026-12-28T18:00:00Z", raw),
            listed("NEAR", 40.1, "2026-12-28T17:15:00Z", raw),
            listed("NEAR", 40.1, "2026-12-28T18:20:00Z", raw),
            // Nearer, but silent around takeoff.
            listed("OLD1", 40.0, "2026-12-28T16:59:00Z", raw),
            listed("AWAY", 40.46, "2026-12-28T18:00:00Z", raw),
        ];
        let takeoff = at("2026-12-28T18:00:00Z");
        let found = best(from_service(&list, HERE), takeoff).unwrap();
        assert_eq!(
            (found.station.as_str(), found.observed_at),
            ("NEAR", at("2026-12-28T18:20:00Z"))
        );
        assert!((found.distance_m - 11_119.0).abs() < 2.0);
        assert_eq!(best(from_service(&list[3..], HERE), takeoff), None);
    }

    #[test]
    fn reads_the_service() {
        let mut item = listed(
            "KAAA",
            40.1,
            "2026-12-28T18:00:00Z",
            "METAR KAAA 281800Z VRB04G15KT 2SM -RA BKN025 07/M18 A3023 RMK 9999",
        );
        for (key, value) in [
            ("wdir", json!("VRB")),
            ("visib", json!(2)),
            ("wgst", json!(15)),
            ("wxString", json!("-RA")),
        ] {
            item[key] = value;
        }
        let broken = json!({"icaoId": "KBBB", "lat": 40.0});
        let found = from_service(&[broken, item], HERE);
        assert_eq!(found.len(), 1);
        let metar = &found[0];
        assert!(metar.wind_variable && metar.wind_direction_deg.is_none());
        assert_eq!(
            (metar.wind_speed_kt, metar.wind_gust_kt),
            (Some(3.0), Some(15.0))
        );
        assert!(!metar.visibility_or_more, "remarks do not count");
        assert_eq!(metar.weather.as_deref(), Some("-RA"));
        assert_eq!(metar.flight_category.as_deref(), Some("IFR"));
    }

    #[test]
    fn flight_categories() {
        let layer = |cover: &str, base_ft| CloudLayer {
            cover: cover.into(),
            base_ft,
        };
        let category = |visibility, clouds: &[CloudLayer], raw| {
            flight_category(visibility, clouds, raw).unwrap_or_default()
        };
        assert_eq!(category(Some(10.0), &[], "10SM CLR"), "VFR");
        assert_eq!(
            category(Some(10.0), &[layer("SCT", Some(300.0))], ""),
            "VFR"
        );
        assert_eq!(
            category(Some(10.0), &[layer("OVC", Some(3_000.0))], ""),
            "MVFR"
        );
        assert_eq!(category(Some(5.0), &[], "CLR"), "MVFR");
        assert_eq!(
            category(Some(10.0), &[layer("BKN", Some(900.0))], ""),
            "IFR"
        );
        assert_eq!(category(Some(0.5), &[], "CLR"), "LIFR");
        assert_eq!(
            category(Some(10.0), &[layer("VV", Some(200.0))], ""),
            "LIFR"
        );
        // Not enough to go by.
        assert_eq!(category(None, &[], "CLR"), "");
        assert_eq!(category(Some(10.0), &[], ""), "");
        assert_eq!(category(Some(10.0), &[layer("OVC", None)], ""), "");
    }

    #[test]
    fn reads_the_archive() {
        let list = [
            json!({"icaoId": "KBBB", "site": "B", "lat": 40.2, "lon": -105.0, "siteType": ["METAR", "TAF"]}),
            json!({"icaoId": "KAAA", "site": "A", "lat": 40.1, "lon": -105.0, "siteType": ["METAR"]}),
            json!({"icaoId": "KTAF", "site": "T", "lat": 40.0, "lon": -105.0, "siteType": ["TAF"]}),
            json!({"icaoId": "KFAR", "site": "F", "lat": 41.0, "lon": -105.0, "siteType": ["METAR"]}),
        ];
        let stations = stations(&list, HERE);
        let ids: Vec<_> = stations.iter().map(Station::archive_id).collect();
        assert_eq!(ids, ["AAA", "BBB"]);

        let csv = format!(
            "station,valid,{ARCHIVE_COLUMNS}\n\
             AAA,2025-06-01 17:53,26.67,11.67,110.00,4.00,,29.99,10.00,FEW,8000.00,OVC,12000.00,,,,,-RA BR,KAAA 011753Z 11004KT 10SM -RA BR FEW080 OVC120\n\
             BBB,2025-06-01 17:55,,,0.00,0.00,,,,CLR,,,,,,,,,KBBB 011755Z AUTO 00000KT CLR\n\
             ZZZ,2025-06-01 17:55,,,,,,,,,,,,,,,,,KZZZ 011755Z\n"
        );
        let found = from_archive(&csv, &stations).unwrap();
        assert_eq!(found.len(), 2);
        assert_eq!(
            (found[0].station.as_str(), found[0].name.as_str()),
            ("KAAA", "A")
        );
        assert_eq!(found[0].observed_at, at("2025-06-01T17:53:00Z"));
        assert_eq!(found[0].pressure_hpa, Some(1015.6));
        assert_eq!(found[0].clouds[1].base_ft, Some(12_000.0));
        assert_eq!(found[0].weather.as_deref(), Some("-RA BR"));
        assert_eq!(found[0].flight_category.as_deref(), Some("VFR"));
        assert!(found[0].visibility_or_more);
        assert_eq!(found[1].wind_direction_deg, None, "calm");
        assert!(found[1].clouds.is_empty() && found[1].flight_category.is_none());
        assert!(from_archive("Service is busy", &stations).is_none());
    }

    #[test]
    fn the_box_is_rough_and_contains_the_whole_circle() {
        assert_eq!(HERE.rough_box(), "39.5,-105.6,40.5,-104.4");
        let north = Place {
            lat: 89.9,
            lon: 179.0,
        };
        assert_eq!(north.rough_box(), "89.4,153.2,90.0,180.0");
        let south_west = Place {
            lat: -33.87,
            lon: -179.9,
        };
        assert_eq!(south_west.rough_box(), "-34.4,-180.0,-33.4,-179.3");
    }
}
