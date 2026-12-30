//! Equipment health of a flight: battery cell balance, and faults and alerts
//! the aircraft reported. Storage is in `health_store.rs`.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

use crate::flight_details::Software;

/// How far cells may typically be apart during a flight, in millivolts.
const SPREAD_CAUTION_MV: f64 = 50.0;
const SPREAD_WARNING_MV: f64 = 100.0;
/// How low a cell may go, in volts.
const LOW_CELL_CAUTION_V: f64 = 3.3;
const LOW_CELL_WARNING_V: f64 = 3.0;
/// Voltages outside this range are missing readings, not real cells.
const CELL_VOLTS: std::ops::RangeInclusive<f64> = 0.5..=5.0;
/// DJI's alert codes for battery faults. Other `0x11` codes are about motors,
/// gimbals and more.
const BATTERY_ALERT_PREFIX: &str = "0X110B";

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum HealthLevel {
    Ok,
    Caution,
    Warning,
}

/// One moment of a battery. `cells` is empty when they were not measured.
#[derive(Debug, Clone, Default)]
pub struct BatteryReading {
    pub cells: Vec<f64>,
    pub temperature: Option<f64>,
    pub full_capacity: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CellFigures {
    pub lowest_v: f64,
    /// Average distance from the average of all cells; negative is weaker.
    pub deviation_mv: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CellBalance {
    /// Difference between the highest and lowest cell: median and maximum.
    pub typical_spread_mv: f64,
    pub max_spread_mv: f64,
    pub lowest_v: f64,
    /// The cell furthest below the others on average, counted from 1.
    pub weakest_cell: usize,
    pub cell_count: usize,
    /// Every cell in order. Left out of lists of flights.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub cells: Vec<CellFigures>,
}

/// What a flight's readings say about one battery.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct BatteryFigures {
    pub balance: Option<CellBalance>,
    pub max_temperature: Option<f64>,
    pub full_capacity: Option<f64>,
}

fn round_to(value: f64, places: i32) -> f64 {
    let scale = 10f64.powi(places);
    (value * scale).round() / scale
}

fn highest(values: impl Iterator<Item = Option<f64>>) -> Option<f64> {
    values
        .flatten()
        .filter(|v| v.is_finite())
        .reduce(f64::max)
        .map(|v| round_to(v, 1))
}

fn cell_balance(readings: &[BatteryReading]) -> Option<CellBalance> {
    let usable =
        |r: &&BatteryReading| r.cells.len() > 1 && r.cells.iter().all(|v| CELL_VOLTS.contains(v));
    let count = readings.iter().find(usable)?.cells.len();
    let measured: Vec<&[f64]> = readings
        .iter()
        .filter(usable)
        .filter(|r| r.cells.len() == count)
        .map(|r| r.cells.as_slice())
        .collect();

    let lowest = |values: &[f64]| values.iter().copied().fold(f64::INFINITY, f64::min);
    let mut spreads: Vec<f64> = measured
        .iter()
        .map(|cells| (cells.iter().copied().fold(0.0, f64::max) - lowest(cells)) * 1000.0)
        .collect();
    spreads.sort_by(f64::total_cmp);
    let max_spread = *spreads.last()?;
    // Real cells are never always equal: the log divided the battery's voltage.
    if round_to(max_spread, 1) == 0.0 {
        return None;
    }

    let mut deviations = vec![0.0; count];
    let mut lows = vec![f64::INFINITY; count];
    for cells in &measured {
        let mean = cells.iter().sum::<f64>() / count as f64;
        for (i, volts) in cells.iter().enumerate() {
            deviations[i] += (volts - mean) * 1000.0 / measured.len() as f64;
            lows[i] = lows[i].min(*volts);
        }
    }
    let weakest = (0..count).min_by(|a, b| deviations[*a].total_cmp(&deviations[*b]))?;
    Some(CellBalance {
        typical_spread_mv: round_to(spreads[(spreads.len() - 1) / 2], 1),
        max_spread_mv: round_to(max_spread, 1),
        lowest_v: round_to(lowest(&lows), 3),
        weakest_cell: weakest + 1,
        cell_count: count,
        cells: lows
            .iter()
            .zip(&deviations)
            .map(|(low, deviation)| CellFigures {
                lowest_v: round_to(*low, 3),
                deviation_mv: round_to(*deviation, 1),
            })
            .collect(),
    })
}

impl BatteryFigures {
    pub fn from_readings(readings: &[BatteryReading]) -> Self {
        Self {
            balance: cell_balance(readings),
            max_temperature: highest(readings.iter().map(|r| r.temperature)),
            full_capacity: highest(readings.iter().map(|r| r.full_capacity)).filter(|c| *c > 0.0),
        }
    }
}

/// A battery fault reported by the aircraft.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatteryFault {
    /// 0 is the whole set.
    pub slot: u8,
    pub fault: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cell: Option<u32>,
    #[serde(default)]
    pub timestamp_ms: i64,
}

/// An alert with a DJI code; repeats in a flight are counted.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthAlert {
    pub code: String,
    pub message: String,
    pub level: HealthLevel,
    pub count: i64,
    pub first_ms: i64,
}

impl HealthAlert {
    pub fn is_about_battery(&self) -> bool {
        // Some logs write the code as a decimal number.
        let code = match self.code.trim().parse::<u32>() {
            Ok(number) => format!("0X{number:X}"),
            Err(_) => self.code.trim().to_uppercase(),
        };
        code.starts_with(BATTERY_ALERT_PREFIX)
    }
}

/// The level of a flight message. `caution` is the app's most serious type.
pub fn message_level(message_type: &str) -> HealthLevel {
    match message_type {
        "caution" => HealthLevel::Warning,
        _ => HealthLevel::Caution,
    }
}

/// Something about a battery that needs attention.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum BatteryFinding {
    CellSpread {
        level: HealthLevel,
        spread_mv: f64,
    },
    LowCell {
        level: HealthLevel,
        lowest_v: f64,
    },
    Fault {
        level: HealthLevel,
        #[serde(flatten)]
        fault: BatteryFault,
    },
}

impl BatteryFinding {
    fn level(&self) -> HealthLevel {
        match self {
            Self::CellSpread { level, .. }
            | Self::LowCell { level, .. }
            | Self::Fault { level, .. } => *level,
        }
    }
}

fn balance_findings(balance: &CellBalance) -> Vec<BatteryFinding> {
    let spread_mv = balance.typical_spread_mv;
    let lowest_v = balance.lowest_v;
    let graded = |warning: bool, caution: bool| match (warning, caution) {
        (true, _) => Some(HealthLevel::Warning),
        (_, true) => Some(HealthLevel::Caution),
        _ => None,
    };
    let spread = graded(
        spread_mv >= SPREAD_WARNING_MV,
        spread_mv >= SPREAD_CAUTION_MV,
    )
    .map(|level| BatteryFinding::CellSpread { level, spread_mv });
    let low = graded(lowest_v < LOW_CELL_WARNING_V, lowest_v < LOW_CELL_CAUTION_V)
        .map(|level| BatteryFinding::LowCell { level, lowest_v });
    spread.into_iter().chain(low).collect()
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatteryHealth {
    pub slot: u8,
    pub serial: Option<String>,
    pub cycle_count: Option<i32>,
    /// Remaining life in percent, as the battery reports it.
    pub battery_life: Option<i32>,
    #[serde(flatten)]
    pub figures: BatteryFigures,
    pub findings: Vec<BatteryFinding>,
    /// Null when the log has nothing to judge the battery by.
    pub level: Option<HealthLevel>,
}

impl BatteryHealth {
    /// Judge the battery by its cells, the faults and the battery alerts of its flight.
    pub fn assess(&mut self, faults: &[BatteryFault], alerts: &[HealthAlert]) {
        let own = faults.iter().filter(|f| f.slot == self.slot || f.slot == 0);
        self.findings = self
            .figures
            .balance
            .iter()
            .flat_map(balance_findings)
            .chain(own.cloned().map(|fault| BatteryFinding::Fault {
                level: HealthLevel::Warning,
                fault,
            }))
            .collect();
        let measured = self.figures.balance.as_ref().map(|_| HealthLevel::Ok);
        self.level = self
            .findings
            .iter()
            .map(BatteryFinding::level)
            .chain(
                alerts
                    .iter()
                    .filter(|a| a.is_about_battery())
                    .map(|a| a.level),
            )
            .chain(measured)
            .max();
    }
}

/// Health of everything used in one flight, and what it ran on.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FlightHealth {
    pub flight_id: i64,
    pub aircraft_serial: Option<String>,
    pub controller_serial: Option<String>,
    /// Null when the log has no messages at all, so silence means nothing.
    pub aircraft_level: Option<HealthLevel>,
    /// About anything but the batteries.
    pub aircraft_alerts: Vec<HealthAlert>,
    /// These do not say which battery they mean.
    pub battery_alerts: Vec<HealthAlert>,
    pub batteries: Vec<BatteryHealth>,
    /// Version by part, such as `aircraft` or `battery1`.
    pub firmware: BTreeMap<String, String>,
    pub software: Software,
}

impl FlightHealth {
    pub fn add_alerts(&mut self, alerts: Vec<HealthAlert>, has_messages: bool) {
        let (battery, aircraft) = alerts.into_iter().partition(HealthAlert::is_about_battery);
        self.battery_alerts = battery;
        self.aircraft_alerts = aircraft;
        let silent = has_messages.then_some(HealthLevel::Ok);
        self.aircraft_level = self
            .aircraft_alerts
            .iter()
            .map(|a| a.level)
            .chain(silent)
            .max();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn readings(cells: &[&[f64]]) -> Vec<BatteryReading> {
        let reading = |cells: &&[f64]| BatteryReading {
            cells: cells.to_vec(),
            ..Default::default()
        };
        cells.iter().map(reading).collect()
    }

    fn battery(cells: &[&[f64]]) -> BatteryHealth {
        BatteryHealth {
            slot: 1,
            serial: None,
            cycle_count: None,
            battery_life: None,
            figures: BatteryFigures::from_readings(&readings(cells)),
            findings: vec![],
            level: None,
        }
    }

    fn fault(slot: u8) -> BatteryFault {
        BatteryFault {
            slot,
            fault: "cellDamaged".into(),
            cell: Some(3),
            timestamp_ms: 5,
        }
    }

    fn alert(code: &str, level: HealthLevel) -> HealthAlert {
        HealthAlert {
            code: code.into(),
            message: "Synthetic".into(),
            level,
            count: 1,
            first_ms: 0,
        }
    }

    #[test]
    fn measures_the_balance_of_the_cells() {
        let balance = cell_balance(&readings(&[
            &[4.10, 4.11, 4.08],
            &[0.0, 0.0, 0.0], // not measured yet
            &[4.00, 4.00],    // a broken row
            &[3.90, 3.92, 3.70],
            &[4.00, 4.01, 3.99],
        ]))
        .unwrap();
        assert_eq!(balance.typical_spread_mv, 30.0);
        assert_eq!(balance.max_spread_mv, 220.0);
        assert_eq!(balance.lowest_v, 3.7);
        assert_eq!((balance.weakest_cell, balance.cell_count), (3, 3));
        assert_eq!(balance.cells[0].lowest_v, 3.9);
        assert!((balance.cells.iter().map(|c| c.deviation_mv).sum::<f64>()).abs() < 0.2);
    }

    #[test]
    fn unmeasured_cells_give_no_balance() {
        for cells in [
            &[][..],
            &[&[][..], &[4.0]],
            &[&[4.0, 4.0], &[3.9, 3.9]],
            &[&[4.0, f64::NAN]],
        ] {
            assert_eq!(cell_balance(&readings(cells)), None);
        }
    }

    #[test]
    fn keeps_the_highest_temperature_and_capacity() {
        let reading = |temperature, full_capacity| BatteryReading {
            temperature,
            full_capacity,
            ..Default::default()
        };
        let figures = BatteryFigures::from_readings(&[
            reading(Some(-5.0), None),
            reading(None, Some(0.0)),
            reading(Some(f64::NAN), Some(5800.0)),
        ]);
        assert_eq!(figures.max_temperature, Some(-5.0));
        assert_eq!(figures.full_capacity, Some(5800.0));
        assert_eq!(BatteryFigures::from_readings(&[]), Default::default());
    }

    #[test]
    fn limits_apply_from_their_exact_value() {
        use HealthLevel::*;
        for (cells, expected) in [
            ([4.000, 3.951], Ok),
            ([4.000, 3.950], Caution),
            ([4.000, 3.901], Caution),
            ([4.000, 3.900], Warning),
            ([3.310, 3.300], Ok),
            ([3.310, 3.299], Caution),
            ([3.010, 3.000], Caution),
            ([3.010, 2.999], Warning),
        ] {
            let mut pack = battery(&[&cells]);
            pack.assess(&[], &[]);
            assert_eq!(pack.level, Some(expected), "{cells:?}");
            assert_eq!(pack.findings.is_empty(), expected == Ok);
        }
    }

    #[test]
    fn faults_and_battery_alerts_count_for_the_right_battery() {
        let healthy: &[&[f64]] = &[&[4.0, 3.99]];
        let level = |cells: &[&[f64]], faults: &[BatteryFault], alerts: &[HealthAlert]| {
            let mut pack = battery(cells);
            pack.assess(faults, alerts);
            pack.level
        };
        assert_eq!(level(&[], &[], &[]), None);
        assert_eq!(level(&[], &[fault(1)], &[]), Some(HealthLevel::Warning));
        assert_eq!(level(healthy, &[fault(0)], &[]), Some(HealthLevel::Warning));
        assert_eq!(level(healthy, &[fault(2)], &[]), Some(HealthLevel::Ok));
        let caution = |code| [alert(code, HealthLevel::Caution)];
        let battery_alert = level(healthy, &[], &caution("0x110b0001"));
        assert_eq!(battery_alert, Some(HealthLevel::Caution));
        let motor_alert = level(healthy, &[], &caution("0x11000002"));
        assert_eq!(motor_alert, Some(HealthLevel::Ok));
    }

    #[test]
    fn findings_have_a_flat_form() {
        let mut pack = battery(&[&[4.0, 3.9]]);
        pack.assess(&[fault(1)], &[]);
        assert_eq!(
            serde_json::to_value(&pack.findings).unwrap(),
            serde_json::json!([
                {"kind": "cellSpread", "level": "warning", "spreadMv": 100.0},
                {"kind": "fault", "level": "warning", "slot": 1, "fault": "cellDamaged", "cell": 3, "timestampMs": 5},
            ])
        );
    }

    #[test]
    fn battery_alerts_are_known_by_either_way_of_writing_the_code() {
        let about_battery = |code: &str| {
            let alert = HealthAlert {
                code: code.into(),
                message: String::new(),
                level: HealthLevel::Caution,
                count: 1,
                first_ms: 0,
            };
            alert.is_about_battery()
        };
        // 0x110B0002 and 0x1F200000 as decimal numbers.
        for code in ["0x110B0002", "0X110b0002", " 285933570 "] {
            assert!(about_battery(code), "{code}");
        }
        for code in ["0x16100001", "522190848", "110", "E-1"] {
            assert!(!about_battery(code), "{code}");
        }
    }
}
