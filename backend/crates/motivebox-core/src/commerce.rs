//! What Motivebox sells and what each workspace may use, from MOTIVEBOX.md sections 4 and 5.

use chrono::{DateTime, Duration, Months, Utc};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

/// Credits given once to an account that signed up by itself.
pub const TRIAL_CREDITS: i64 = 75;
pub const TRIAL_DAYS: i32 = 7;
/// Any purchase restarts this for the whole balance.
pub const CREDIT_VALIDITY_MONTHS: i32 = 12;
/// After a pass ends, everything stays as it was for this long.
pub const GRACE_DAYS: i64 = 7;
/// The day of the grace period on which the workspace's own provider keys stop being used.
pub const OWN_KEYS_PAUSE_DAY: i64 = 4;
/// How long after a pass its files may stay above the smaller storage limit.
pub const CLEANUP_DAYS: i64 = 30;
/// Without a purchase or a pass for this long, unused media above the storage limit is removed.
pub const RETENTION_DAYS: i64 = 90;
pub const RETENTION_WARNING_DAY: i64 = 75;

/// What an affiliate earns on each payment of a customer they brought.
pub const AFFILIATE_PERCENT: i64 = 20;
/// Payments count for this long after the customer signed up.
pub const AFFILIATE_MONTHS: u32 = 12;
/// A payment can be refunded in this time, so its share waits.
pub const AFFILIATE_HOLD_DAYS: i64 = 14;
/// Transfers are made by hand, so a small one is not worth it.
pub const AFFILIATE_MIN_BANK_IDR: i64 = 100_000;
/// Taken as credits, earnings buy at the price of a large pack.
pub const AFFILIATE_IDR_PER_CREDIT: i64 = 150;

pub fn commission_idr(paid_idr: i64) -> i64 {
    paid_idr * AFFILIATE_PERCENT / 100
}

/// Rupiah for a dollar, for prices and reports. MOTIVEBOX.md says when to review it.
pub const IDR_PER_USD: i64 = 18_500;

const GB: i64 = 1024 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum CreditPack {
    Starter,
    Creator,
    Pro,
    Studio,
    /// For episodes of many minutes.
    Long,
    Channel,
}

impl CreditPack {
    pub const ALL: [Self; 6] = [
        Self::Starter,
        Self::Creator,
        Self::Pro,
        Self::Studio,
        Self::Long,
        Self::Channel,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Starter => "starter",
            Self::Creator => "creator",
            Self::Pro => "pro",
            Self::Studio => "studio",
            Self::Long => "long",
            Self::Channel => "channel",
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Starter => "Starter Pack",
            Self::Creator => "Creator Pack",
            Self::Pro => "Pro Pack",
            Self::Studio => "Studio Pack",
            Self::Long => "Long Pack",
            Self::Channel => "Channel Pack",
        }
    }

    pub fn price_idr(self) -> i64 {
        match self {
            Self::Starter => 50_000,
            Self::Creator => 99_000,
            Self::Pro => 249_000,
            Self::Studio => 499_000,
            Self::Long => 899_000,
            Self::Channel => 1_749_000,
        }
    }

    pub fn price_usd_cents(self) -> i64 {
        match self {
            Self::Starter => 500,
            Self::Creator => 900,
            Self::Pro => 1_900,
            Self::Studio => 3_900,
            Self::Long => 6_900,
            Self::Channel => 12_900,
        }
    }

    pub fn credits(self) -> i64 {
        match self {
            Self::Starter => 250,
            Self::Creator => 520,
            Self::Pro => 1_400,
            Self::Studio => 3_000,
            Self::Long => 6_000,
            Self::Channel => 12_000,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum PassPlan {
    Editor,
    Pro,
    Studio,
}

impl PassPlan {
    pub const ALL: [Self; 3] = [Self::Editor, Self::Pro, Self::Studio];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Editor => "editor",
            Self::Pro => "pro",
            Self::Studio => "studio",
        }
    }

    pub fn parse(raw: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|plan| plan.as_str() == raw)
    }

    pub fn name(self) -> &'static str {
        match self {
            Self::Editor => "Editor Pass",
            Self::Pro => "Pro Pass",
            Self::Studio => "Studio Pass",
        }
    }

    pub fn price_idr(self, term: PassTerm) -> i64 {
        let (month, month_of_year) = match self {
            Self::Editor => (99_000, 79_000),
            Self::Pro => (199_000, 159_000),
            Self::Studio => (399_000, 319_000),
        };
        match term {
            PassTerm::Month => month,
            PassTerm::Year => month_of_year * 12,
        }
    }

    pub fn price_usd_cents(self, term: PassTerm) -> i64 {
        let (month, month_of_year) = match self {
            Self::Editor => (900, 700),
            Self::Pro => (1_900, 1_500),
            Self::Studio => (3_900, 3_100),
        };
        match term {
            PassTerm::Month => month,
            PassTerm::Year => month_of_year * 12,
        }
    }

    pub fn render_seconds_per_month(self) -> i64 {
        60 * match self {
            Self::Editor => 30,
            Self::Pro => 90,
            Self::Studio => 240,
        }
    }

    pub fn ai_edits_per_month(self) -> i64 {
        match self {
            Self::Editor => 50,
            Self::Pro => 150,
            Self::Studio => 400,
        }
    }

    pub fn pack_bonus_percent(self) -> i64 {
        match self {
            Self::Editor => 10,
            Self::Pro => 15,
            Self::Studio => 20,
        }
    }

    pub fn limits(self) -> Limits {
        match self {
            Self::Editor => Limits {
                projects: Some(3),
                characters: 10,
                storage_bytes: 15 * GB,
                seats: 1,
            },
            Self::Pro => Limits {
                projects: Some(10),
                characters: 30,
                storage_bytes: 50 * GB,
                seats: 1,
            },
            Self::Studio => Limits {
                projects: None,
                characters: 50,
                storage_bytes: 150 * GB,
                seats: 5,
            },
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum PassTerm {
    Month,
    Year,
}

impl PassTerm {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Month => "month",
            Self::Year => "year",
        }
    }

    pub fn months(self) -> u32 {
        match self {
            Self::Month => 1,
            Self::Year => 12,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
pub struct Limits {
    /// Projects that can be edited at the same time. None is unlimited.
    pub projects: Option<i64>,
    /// Characters over all projects.
    pub characters: i64,
    pub storage_bytes: i64,
    pub seats: i64,
}

impl Limits {
    pub const PAYG: Self = Self {
        projects: Some(1),
        characters: 3,
        storage_bytes: 2 * GB,
        seats: 1,
    };
    /// Workspaces invited by Motivebox, which pay nothing.
    pub const INVITED: Self = Self {
        projects: None,
        characters: 50,
        storage_bytes: 50 * GB,
        seats: 5,
    };
}

/// A pass and how far past its end it is. Nothing switches this over at midnight: it follows from
/// the dates.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Pass {
    pub plan: PassPlan,
    pub started_at: DateTime<Utc>,
    pub ends_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum PassState {
    Active,
    Grace,
    Ended,
}

impl Pass {
    pub fn state(&self, now: DateTime<Utc>) -> PassState {
        if now < self.ends_at {
            PassState::Active
        } else if now < self.ends_at + Duration::days(GRACE_DAYS) {
            PassState::Grace
        } else {
            PassState::Ended
        }
    }

    /// Whether the workspace's own provider keys still work.
    pub fn allows_own_keys(&self, now: DateTime<Utc>) -> bool {
        now < self.ends_at + Duration::days(OWN_KEYS_PAUSE_DAY - 1)
    }

    /// Start of the current month of allowances. They renew on the day of the month the pass began.
    pub fn usage_month(&self, now: DateTime<Utc>) -> DateTime<Utc> {
        let mut start = self.started_at;
        for month in 1.. {
            match self.started_at.checked_add_months(Months::new(month)) {
                Some(next) if next <= now => start = next,
                _ => break,
            }
        }
        start
    }

    /// The pass after somebody was given days of one. A better pass that runs already keeps its plan
    /// and gets the days by value, and a smaller one is carried over in the same way.
    pub fn gifted(current: Option<Self>, plan: PassPlan, days: i64, now: DateTime<Utc>) -> Self {
        let price = |plan: PassPlan| plan.price_idr(PassTerm::Month);
        let gift = Duration::days(days).num_seconds();
        match current.filter(|pass| pass.ends_at > now) {
            Some(pass) if pass.plan >= plan => Self {
                ends_at: pass.ends_at + Duration::seconds(gift * price(plan) / price(pass.plan)),
                ..pass
            },
            other => {
                let carried = other.map_or(0, |pass| {
                    (pass.ends_at - now).num_seconds() * price(pass.plan) / price(plan)
                });
                Self {
                    plan,
                    started_at: now,
                    ends_at: now + Duration::seconds(gift + carried),
                }
            }
        }
    }

    /// The pass after paying for another term. Days left on another plan are carried over by value.
    pub fn renewed(
        current: Option<Self>,
        plan: PassPlan,
        term: PassTerm,
        now: DateTime<Utc>,
    ) -> Self {
        let term_months = Months::new(term.months());
        match current.filter(|pass| pass.ends_at > now) {
            Some(pass) if pass.plan == plan => Self {
                ends_at: pass.ends_at + term_months,
                ..pass
            },
            other => {
                let carried = other.map_or(0, |pass| {
                    (pass.ends_at - now).num_seconds() * pass.plan.price_idr(PassTerm::Month)
                        / plan.price_idr(PassTerm::Month)
                });
                Self {
                    plan,
                    started_at: now,
                    ends_at: now + term_months + Duration::seconds(carried),
                }
            }
        }
    }
}

/// Credits of a pack for a workspace with this active pass.
pub fn pack_credits(pack: CreditPack, plan: Option<PassPlan>) -> i64 {
    let bonus = plan.map_or(0, PassPlan::pack_bonus_percent);
    pack.credits() + pack.credits() * bonus / 100
}

/// Splits an export between the minutes left in a pass and credits for the rest.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ExportCharge {
    pub pass_seconds: i64,
    pub credits: i64,
}

pub fn export_charge(duration_sec: i64, pass_seconds_left: Option<i64>) -> ExportCharge {
    let per_half_minute = if pass_seconds_left.is_some() { 4 } else { 6 };
    let pass_seconds = duration_sec.min(pass_seconds_left.unwrap_or(0).max(0));
    let rest = duration_sec - pass_seconds;
    ExportCharge {
        pass_seconds,
        credits: (rest + 29) / 30 * per_half_minute,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(day: i64) -> DateTime<Utc> {
        DateTime::from_timestamp(1_800_000_000, 0).unwrap() + Duration::days(day)
    }

    fn pass(plan: PassPlan) -> Pass {
        Pass {
            plan,
            started_at: at(0),
            ends_at: at(30),
        }
    }

    #[test]
    fn a_bigger_pack_makes_each_credit_cheaper_in_both_currencies() {
        for pair in CreditPack::ALL.windows(2) {
            let (small, big) = (pair[0], pair[1]);
            assert!(big.price_idr() * small.credits() < small.price_idr() * big.credits());
            assert!(
                big.price_usd_cents() * small.credits() < small.price_usd_cents() * big.credits()
            );
        }
    }

    #[test]
    fn a_pass_ends_in_the_steps_of_the_downgrade_policy() {
        let pass = pass(PassPlan::Editor);
        assert_eq!(pass.state(at(29)), PassState::Active);
        assert_eq!(pass.state(at(30)), PassState::Grace);
        // Day 1 of the grace period is the day the pass ended, so day 4 starts three days later.
        assert!(pass.allows_own_keys(at(32)));
        assert!(!pass.allows_own_keys(at(33)));
        assert_eq!(pass.state(at(36)), PassState::Grace);
        assert_eq!(pass.state(at(37)), PassState::Ended);
    }

    #[test]
    fn renewing_early_adds_to_the_end_and_keeps_the_allowance_day() {
        let renewed = Pass::renewed(
            Some(pass(PassPlan::Pro)),
            PassPlan::Pro,
            PassTerm::Month,
            at(20),
        );
        assert_eq!(renewed.started_at, at(0));
        assert_eq!(renewed.ends_at, at(30) + Months::new(1));
    }

    #[test]
    fn changing_plan_carries_the_days_left_by_value() {
        // Ten days of the 199k plan are worth a little under five days of the 399k plan.
        let upgraded = Pass::renewed(
            Some(pass(PassPlan::Pro)),
            PassPlan::Studio,
            PassTerm::Month,
            at(20),
        );
        let extra = upgraded.ends_at - (at(20) + Months::new(1));
        assert_eq!(extra.num_seconds(), 10 * 86_400 * 199 / 399);
        assert_eq!(upgraded.started_at, at(20));
    }

    #[test]
    fn days_that_were_given_never_make_a_pass_smaller() {
        let given = |current, plan| Pass::gifted(current, plan, 30, at(20));
        assert_eq!(given(None, PassPlan::Pro).ends_at, at(50));
        let same = given(Some(pass(PassPlan::Pro)), PassPlan::Pro);
        assert_eq!((same.started_at, same.ends_at), (at(0), at(60)));
        // A month of the 99k plan is worth a little over seven days of the 399k plan.
        let better = given(Some(pass(PassPlan::Studio)), PassPlan::Editor);
        assert_eq!(better.plan, PassPlan::Studio);
        assert_eq!(
            (better.ends_at - at(30)).num_seconds(),
            30 * 86_400 * 99 / 399
        );
        let bigger = given(Some(pass(PassPlan::Editor)), PassPlan::Studio);
        assert_eq!(bigger.plan, PassPlan::Studio);
        assert_eq!(
            (bigger.ends_at - at(50)).num_seconds(),
            10 * 86_400 * 99 / 399
        );
    }

    #[test]
    fn an_ended_pass_starts_again_from_today() {
        let renewed = Pass::renewed(
            Some(pass(PassPlan::Editor)),
            PassPlan::Editor,
            PassTerm::Year,
            at(50),
        );
        assert_eq!(renewed.started_at, at(50));
        assert_eq!(renewed.ends_at, at(50) + Months::new(12));
    }

    #[test]
    fn allowances_renew_monthly_within_a_year() {
        let year = Pass {
            ends_at: at(0) + Months::new(12),
            ..pass(PassPlan::Editor)
        };
        assert_eq!(year.usage_month(at(5)), at(0));
        assert_eq!(year.usage_month(at(65)), at(0) + Months::new(2));
    }

    #[test]
    fn exports_use_pass_minutes_first() {
        // 60 seconds without a pass is 12 credits, as in the worked example.
        assert_eq!(export_charge(60, None).credits, 12);
        assert_eq!(
            export_charge(60, Some(600)),
            ExportCharge {
                pass_seconds: 60,
                credits: 0
            }
        );
        assert_eq!(
            export_charge(60, Some(25)),
            ExportCharge {
                pass_seconds: 25,
                credits: 8
            }
        );
    }

    #[test]
    fn pass_holders_get_a_pack_bonus() {
        assert_eq!(pack_credits(CreditPack::Creator, None), 520);
        assert_eq!(
            pack_credits(CreditPack::Creator, Some(PassPlan::Editor)),
            572
        );
        assert_eq!(
            pack_credits(CreditPack::Studio, Some(PassPlan::Studio)),
            3_600
        );
    }
}
