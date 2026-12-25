//! What Motivebox sells and what each workspace may use, from MOTIVEBOX.md sections 4 and 5.

use chrono::{DateTime, Duration, Months, Utc};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::credits::EXPORT_PER_HALF_MINUTE;

/// Credits a workspace without a plan gets every month: three videos of a minute with camera
/// footage, made by the saver models.
pub const FREE_CREDITS_PER_MONTH: i64 = 60;
/// Work without a plan stays at every level, and without the mark, for this long after a top-up
/// even when its credits are used up, so that a video that took the last ones can be exported.
pub const TOP_UP_PERKS_DAYS: i64 = 30;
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

/// A top-up of credits is any amount between these. Rupiah stop at what QRIS takes at once.
pub const TOP_UP_MIN_IDR: i64 = 20_000;
pub const TOP_UP_MAX_IDR: i64 = 10_000_000;
pub const TOP_UP_MIN_USD_CENTS: i64 = 300;
pub const TOP_UP_MAX_USD_CENTS: i64 = 50_000;

/// What credits cost from an amount upwards, the whole amount at that rate.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
pub struct TopUpStep {
    /// In rupiah, or in cents.
    pub from: i64,
    /// Rupiah for a credit, or credits for a dollar.
    pub rate: i64,
}

const fn step(from: i64, rate: i64) -> TopUpStep {
    TopUpStep { from, rate }
}

pub const TOP_UP_STEPS_IDR: [TopUpStep; 6] = [
    step(0, 200),
    step(100_000, 190),
    step(250_000, 178),
    step(500_000, 166),
    step(900_000, 150),
    step(1_750_000, 146),
];
pub const TOP_UP_STEPS_USD: [TopUpStep; 6] = [
    step(0, 84),
    step(600, 87),
    step(1_500, 94),
    step(3_000, 104),
    step(5_000, 115),
    step(9_500, 126),
];

fn rate_at(steps: &[TopUpStep], amount: i64) -> i64 {
    steps
        .iter()
        .rfind(|step| amount >= step.from)
        .map_or(steps[0].rate, |step| step.rate)
}

pub fn top_up_credits_idr(amount: i64) -> i64 {
    amount / rate_at(&TOP_UP_STEPS_IDR, amount)
}

pub fn top_up_credits_usd(cents: i64) -> i64 {
    cents * rate_at(&TOP_UP_STEPS_USD, cents) / 100
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum PassPlan {
    /// Motivebox without credits: the workspace pays its AI providers itself.
    OwnKey,
    Editor,
    Pro,
    Studio,
}

impl PassPlan {
    pub const ALL: [Self; 4] = [Self::OwnKey, Self::Editor, Self::Pro, Self::Studio];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::OwnKey => "own_key",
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
            Self::OwnKey => "Own key plan",
            Self::Editor => "Editor plan",
            Self::Pro => "Pro plan",
            Self::Studio => "Studio plan",
        }
    }

    pub fn price_idr(self, term: PassTerm) -> i64 {
        let (month, month_of_year) = match self {
            Self::OwnKey => (49_000, 39_000),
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
            Self::OwnKey => (400, 320),
            Self::Editor => (700, 560),
            Self::Pro => (1_400, 1_120),
            Self::Studio => (2_800, 2_240),
        };
        match term {
            PassTerm::Month => month,
            PassTerm::Year => month_of_year * 12,
        }
    }

    /// Credits that come with every month of the plan and end with it.
    pub fn credits_per_month(self) -> i64 {
        match self {
            Self::OwnKey => 0,
            Self::Editor => 700,
            Self::Pro => 1_500,
            Self::Studio => 3_200,
        }
    }

    /// Exports on our servers that take no credits. The other plans pay for them with theirs.
    pub fn render_seconds_per_month(self) -> i64 {
        match self {
            Self::OwnKey => 30 * 60,
            _ => 0,
        }
    }

    pub fn limits(self) -> Limits {
        match self {
            Self::OwnKey | Self::Editor => Limits {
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

    /// The current month of allowances, which begin on the day of the month the pass began. The end
    /// may lie after the end of the pass.
    pub fn usage_month(&self, now: DateTime<Utc>) -> PlanMonth {
        PlanMonth::at(self.started_at, now)
    }

    /// Credits of the current month, whole from 30 days on. A shorter one counts by its days, so that days carried over from another plan are worth what they were.
    pub fn credits_this_month(&self, now: DateTime<Utc>) -> i64 {
        let month = self.usage_month(now);
        let whole = (month.ends_at - month.starts_at)
            .num_seconds()
            .min(30 * 86_400);
        let runs = (self.ends_at.min(month.ends_at) - month.starts_at).num_seconds();
        (self.plan.credits_per_month() * runs.clamp(0, whole) + whole - 1) / whole
    }

    /// Time that is carried over when the plan changes. The credits of this month were handed out
    /// and stay, so only the months after it count.
    fn carried_seconds(&self, now: DateTime<Utc>) -> i64 {
        let from = if self.plan.credits_per_month() > 0 {
            self.usage_month(now).ends_at
        } else {
            now
        };
        (self.ends_at - from).num_seconds().max(0)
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
                    pass.carried_seconds(now) * price(pass.plan) / price(plan)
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
                    pass.carried_seconds(now) * pass.plan.price_idr(PassTerm::Month)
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

/// A month of a plan, or of the free credits.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PlanMonth {
    pub starts_at: DateTime<Utc>,
    pub ends_at: DateTime<Utc>,
}

impl PlanMonth {
    /// The month that `now` is in, counted from the day it all began.
    pub fn at(began: DateTime<Utc>, now: DateTime<Utc>) -> Self {
        let mut month = 0;
        loop {
            // Counted from the first day each time: the 31st does not turn into the 28th for good.
            let ends_at = began + Months::new(month + 1);
            if ends_at > now {
                return Self {
                    starts_at: began + Months::new(month),
                    ends_at,
                };
            }
            month += 1;
        }
    }
}

/// Splits an export between the minutes left in a pass and credits for the rest.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ExportCharge {
    pub pass_seconds: i64,
    pub credits: i64,
}

pub fn export_charge(duration_sec: i64, pass_seconds_left: Option<i64>) -> ExportCharge {
    let pass_seconds = duration_sec.min(pass_seconds_left.unwrap_or(0).max(0));
    let rest = duration_sec - pass_seconds;
    ExportCharge {
        pass_seconds,
        credits: (rest + 29) / 30 * EXPORT_PER_HALF_MINUTE,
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
    fn paying_more_never_gives_fewer_credits() {
        for (steps, credits) in [
            (TOP_UP_STEPS_IDR, top_up_credits_idr as fn(i64) -> i64),
            (TOP_UP_STEPS_USD, top_up_credits_usd),
        ] {
            for step in &steps[1..] {
                assert!(credits(step.from) > credits(step.from - 1));
            }
        }
        assert_eq!(top_up_credits_idr(20_000), 100);
        assert_eq!(top_up_credits_idr(50_000), 250);
        assert_eq!(top_up_credits_idr(137_500), 723);
        assert_eq!(top_up_credits_idr(900_000), 6_000);
        assert_eq!(top_up_credits_usd(300), 252);
    }

    #[test]
    fn credits_are_cheaper_in_a_plan_than_in_a_top_up() {
        for plan in PassPlan::ALL
            .into_iter()
            .filter(|p| p.credits_per_month() > 0)
        {
            let (idr, cents) = (
                plan.price_idr(PassTerm::Month),
                plan.price_usd_cents(PassTerm::Month),
            );
            assert!(plan.credits_per_month() > top_up_credits_idr(idr));
            assert!(plan.credits_per_month() > top_up_credits_usd(cents));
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
    fn changing_plan_carries_the_months_that_did_not_begin() {
        let start = at(0);
        let quarter = Pass {
            ends_at: start + Months::new(3),
            ..pass(PassPlan::Pro)
        };
        let change =
            |current| Pass::renewed(Some(current), PassPlan::Studio, PassTerm::Month, at(20));
        let upgraded = change(quarter);
        let left = (quarter.ends_at - (start + Months::new(1))).num_seconds();
        let extra = upgraded.ends_at - (at(20) + Months::new(1));
        assert_eq!(extra.num_seconds(), left * 199 / 399);
        assert_eq!(upgraded.started_at, at(20));
        // The credits of a month that began were given already.
        assert_eq!(change(pass(PassPlan::Pro)).ends_at, at(20) + Months::new(1));
        // A plan without credits is worth its days.
        let own = change(pass(PassPlan::OwnKey)).ends_at - (at(20) + Months::new(1));
        assert_eq!(own.num_seconds(), 10 * 86_400 * 49 / 399);
    }

    #[test]
    fn a_month_that_is_cut_short_has_fewer_credits() {
        let whole = Pass {
            ends_at: at(0) + Months::new(1),
            ..pass(PassPlan::Editor)
        };
        assert_eq!(whole.credits_this_month(at(3)), 700);
        let month = Pass {
            ends_at: at(30),
            ..whole
        };
        assert_eq!(month.credits_this_month(at(3)), 700);
        let days = (whole.ends_at - at(0)).num_days().min(30);
        let week = Pass {
            ends_at: at(7),
            ..whole
        };
        assert_eq!(week.credits_this_month(at(3)), (700 * 7 + days - 1) / days);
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
            bigger.ends_at,
            at(50),
            "the credits of the month that runs are there already"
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
        assert_eq!(year.usage_month(at(5)).starts_at, at(0));
        assert_eq!(year.usage_month(at(65)).starts_at, at(0) + Months::new(2));
    }

    #[test]
    fn exports_use_pass_minutes_first() {
        // 60 seconds without a pass is 4 credits, as in the worked example.
        assert_eq!(export_charge(60, None).credits, 4);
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
                credits: 4
            }
        );
    }
}
