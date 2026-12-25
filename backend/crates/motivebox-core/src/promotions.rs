//! What operators can give away, to whom, and what it does to a purchase.

use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::commerce::{CreditPack, PassPlan, PassTerm};

/// What a credit costs Motivebox, from MOTIVEBOX.md section 4.1. Counts until enough was used to
/// measure it.
pub const CREDIT_COST_IDR: f64 = 78.0;

const MAX_CREDITS: i64 = 10_000;
const MAX_VALID_DAYS: i64 = 365;
const MAX_PASS_DAYS: i64 = 366;
const MAX_BONUS_PERCENT: i64 = 200;
/// Above this a pack is sold below what its credits cost.
const MAX_DISCOUNT_PERCENT: i64 = 70;
const MAX_RULES: usize = 12;
pub const MAX_CHOSEN: usize = 500;

/// Something in the shop.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ShopItem {
    StarterPack,
    CreatorPack,
    ProPack,
    StudioPack,
    LongPack,
    ChannelPack,
    EditorPass,
    ProPass,
    StudioPass,
}

impl From<CreditPack> for ShopItem {
    fn from(pack: CreditPack) -> Self {
        match pack {
            CreditPack::Starter => Self::StarterPack,
            CreditPack::Creator => Self::CreatorPack,
            CreditPack::Pro => Self::ProPack,
            CreditPack::Studio => Self::StudioPack,
            CreditPack::Long => Self::LongPack,
            CreditPack::Channel => Self::ChannelPack,
        }
    }
}

impl From<PassPlan> for ShopItem {
    fn from(plan: PassPlan) -> Self {
        match plan {
            PassPlan::Editor => Self::EditorPass,
            PassPlan::Pro => Self::ProPass,
            PassPlan::Studio => Self::StudioPass,
        }
    }
}

impl ShopItem {
    fn is_pass(self) -> bool {
        matches!(self, Self::EditorPass | Self::ProPass | Self::StudioPass)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Reward {
    /// Promo credits, which wait to be opened.
    Credits {
        credits: i64,
        /// Counted from the day they are opened.
        valid_days: i64,
    },
    /// Days of a Studio Pass, which wait to be opened.
    PassDays { plan: PassPlan, days: i64 },
    /// Promo credits on top of a pack.
    PackBonus {
        percent: i64,
        valid_days: i64,
        /// Empty means every pack.
        items: Vec<ShopItem>,
        /// Otherwise only the next purchase.
        every_purchase: bool,
    },
    /// A lower price.
    Discount {
        percent: i64,
        /// Empty means everything in the shop.
        items: Vec<ShopItem>,
        every_purchase: bool,
    },
}

/// A purchase with an offer applied.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Deal {
    pub price_idr: i64,
    pub price_usd_cents: i64,
    pub promo_credits: i64,
    /// What the customer gains, in rupiah, to find the best of several offers.
    pub worth_idr: i64,
}

impl Reward {
    /// Whether it waits for a click, instead of for a purchase.
    pub fn is_gift(&self) -> bool {
        matches!(self, Self::Credits { .. } | Self::PassDays { .. })
    }

    pub fn is_for_every_purchase(&self) -> bool {
        matches!(
            self,
            Self::PackBonus {
                every_purchase: true,
                ..
            } | Self::Discount {
                every_purchase: true,
                ..
            }
        )
    }

    pub fn problem(&self) -> Option<String> {
        let within = |what: &str, value: i64, max: i64| {
            (!(1..=max).contains(&value)).then(|| format!("{what} has to be from 1 to {max}"))
        };
        let valid = |days: i64| within("the number of days", days, MAX_VALID_DAYS);
        match self {
            Self::Credits {
                credits,
                valid_days,
            } => within("the number of credits", *credits, MAX_CREDITS).or(valid(*valid_days)),
            Self::PassDays { days, .. } => within("the number of days", *days, MAX_PASS_DAYS),
            Self::PackBonus {
                percent,
                valid_days,
                items,
                ..
            } => within("the bonus in percent", *percent, MAX_BONUS_PERCENT)
                .or(valid(*valid_days))
                .or(items
                    .iter()
                    .any(|item| item.is_pass())
                    .then(|| "a bonus goes with packs, a pass has no credits".to_string())),
            Self::Discount { percent, .. } => {
                within("the discount in percent", *percent, MAX_DISCOUNT_PERCENT)
            }
        }
    }

    /// What this makes of a purchase. None when it does not count for it.
    pub fn deal(
        &self,
        item: ShopItem,
        list_idr: i64,
        list_usd_cents: i64,
        credits: i64,
    ) -> Option<Deal> {
        let counts = |items: &[ShopItem]| items.is_empty() || items.contains(&item);
        match self {
            Self::Credits { .. } | Self::PassDays { .. } => None,
            Self::PackBonus { percent, items, .. } => {
                let promo_credits = credits * percent / 100;
                (counts(items) && promo_credits > 0).then(|| Deal {
                    price_idr: list_idr,
                    price_usd_cents: list_usd_cents,
                    promo_credits,
                    worth_idr: list_idr * promo_credits / credits,
                })
            }
            Self::Discount { percent, items, .. } => counts(items).then(|| {
                // Rounded up to a hundred rupiah and to a cent.
                let price_idr = (list_idr * (100 - percent) + 9_999) / 10_000 * 100;
                Deal {
                    price_idr,
                    price_usd_cents: (list_usd_cents * (100 - percent) + 99) / 100,
                    promo_credits: 0,
                    worth_idr: list_idr - price_idr,
                }
            }),
        }
    }

    /// What one customer gets at the prices of the shop. Offers depend on the purchase.
    pub fn worth_idr(&self) -> Option<i64> {
        match self {
            Self::Credits { credits, .. } => Some(credits * crate::credits::CREDIT_BASE_IDR),
            Self::PassDays { plan, days } => Some(plan.price_idr(PassTerm::Month) * days / 30),
            _ => None,
        }
    }
}

/// How a workspace pays now.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Tier {
    /// Never paid.
    Trial,
    /// Paid before, no pass now.
    Credits,
    Editor,
    Pro,
    Studio,
}

/// Something a rule can ask about a workspace.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum Fact {
    DaysSinceSeen,
    DaysSinceSignup,
    /// Everything it ever paid.
    PaidIdr,
    Payments,
    DaysSincePayment,
    Exports,
    DaysSinceExport,
    /// Bought and promo credits.
    CreditsLeft,
    CreditsUsed30d,
    DaysToPassEnd,
    DaysSincePassEnd,
}

/// True when the fact is known and lies between both ends, which count too.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Rule {
    pub fact: Fact,
    pub min: Option<i64>,
    pub max: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(tag = "who", rename_all = "snake_case", deny_unknown_fields)]
pub enum Audience {
    Everyone,
    Segment {
        /// Empty means any.
        tiers: Vec<Tier>,
        /// All of them have to be true.
        rules: Vec<Rule>,
    },
    Chosen {
        workspaces: Vec<Uuid>,
    },
}

/// What is known about a workspace when somebody looks for an audience.
#[derive(Debug, Clone)]
pub struct Facts {
    pub workspace: Uuid,
    pub tier: Tier,
    pub days_since_seen: i64,
    pub days_since_signup: i64,
    pub paid_idr: i64,
    pub payments: i64,
    pub days_since_payment: Option<i64>,
    pub exports: i64,
    pub days_since_export: Option<i64>,
    pub credits_left: i64,
    pub credits_used_30d: i64,
    pub days_to_pass_end: Option<i64>,
    pub days_since_pass_end: Option<i64>,
}

impl Facts {
    fn value(&self, fact: Fact) -> Option<i64> {
        match fact {
            Fact::DaysSinceSeen => Some(self.days_since_seen),
            Fact::DaysSinceSignup => Some(self.days_since_signup),
            Fact::PaidIdr => Some(self.paid_idr),
            Fact::Payments => Some(self.payments),
            Fact::DaysSincePayment => self.days_since_payment,
            Fact::Exports => Some(self.exports),
            Fact::DaysSinceExport => self.days_since_export,
            Fact::CreditsLeft => Some(self.credits_left),
            Fact::CreditsUsed30d => Some(self.credits_used_30d),
            Fact::DaysToPassEnd => self.days_to_pass_end,
            Fact::DaysSincePassEnd => self.days_since_pass_end,
        }
    }
}

impl Audience {
    pub fn has(&self, facts: &Facts) -> bool {
        match self {
            Self::Everyone => true,
            Self::Chosen { workspaces } => workspaces.contains(&facts.workspace),
            Self::Segment { tiers, rules } => {
                (tiers.is_empty() || tiers.contains(&facts.tier))
                    && rules.iter().all(|rule| {
                        facts.value(rule.fact).is_some_and(|value| {
                            rule.min.is_none_or(|min| value >= min)
                                && rule.max.is_none_or(|max| value <= max)
                        })
                    })
            }
        }
    }

    pub fn problem(&self) -> Option<&'static str> {
        match self {
            Self::Everyone => None,
            Self::Chosen { workspaces } if workspaces.is_empty() => {
                Some("choose at least one workspace")
            }
            Self::Chosen { workspaces } if workspaces.len() > MAX_CHOSEN => {
                Some("choose at most 500 workspaces, or describe them with rules")
            }
            Self::Chosen { .. } => None,
            Self::Segment { tiers, rules } if tiers.is_empty() && rules.is_empty() => {
                Some("add a rule, or give it to everyone")
            }
            Self::Segment { rules, .. } if rules.len() > MAX_RULES => Some("use at most 12 rules"),
            Self::Segment { rules, .. } => {
                rules.iter().find_map(|rule| match (rule.min, rule.max) {
                    (None, None) => Some("a rule needs a number"),
                    (Some(min), Some(max)) if min > max => {
                        Some("a rule goes from the smaller number to the larger one")
                    }
                    (min, max) if min.unwrap_or(0) < 0 || max.unwrap_or(0) < 0 => {
                        Some("a rule cannot have a number below zero")
                    }
                    _ => None,
                })
            }
        }
    }
}

/// An audience that is worth having ready.
pub struct Preset {
    pub id: &'static str,
    pub name: &'static str,
    pub audience: Audience,
}

pub fn presets() -> Vec<Preset> {
    let rule = |fact, min, max| Rule { fact, min, max };
    let segment = |id, name, tiers: &[Tier], rules: &[Rule]| Preset {
        id,
        name,
        audience: Audience::Segment {
            tiers: tiers.to_vec(),
            rules: rules.to_vec(),
        },
    };
    vec![
        segment(
            "loyal",
            "Loyal",
            &[],
            &[
                rule(Fact::Payments, Some(3), None),
                rule(Fact::DaysSinceSeen, None, Some(30)),
            ],
        ),
        segment(
            "big_spenders",
            "Big spenders",
            &[],
            &[rule(Fact::PaidIdr, Some(500_000), None)],
        ),
        segment(
            "new",
            "New this week",
            &[],
            &[rule(Fact::DaysSinceSignup, None, Some(7))],
        ),
        segment(
            "exported_never_paid",
            "Made a video, never paid",
            &[Tier::Trial],
            &[rule(Fact::Exports, Some(1), None)],
        ),
        segment(
            "running_low",
            "Running out of credits",
            &[],
            &[
                rule(Fact::Payments, Some(1), None),
                rule(Fact::CreditsLeft, None, Some(50)),
                rule(Fact::DaysSinceSeen, None, Some(30)),
            ],
        ),
        segment(
            "pass_ending",
            "Pass ends within a week",
            &[],
            &[rule(Fact::DaysToPassEnd, None, Some(7))],
        ),
        segment(
            "pass_ended",
            "Pass not renewed",
            &[],
            &[rule(Fact::DaysSincePassEnd, None, Some(60))],
        ),
        segment(
            "slipping_away",
            "Customers slipping away",
            &[],
            &[
                rule(Fact::Payments, Some(1), None),
                rule(Fact::DaysSinceSeen, Some(30), Some(179)),
            ],
        ),
        segment(
            "gone_6_months",
            "Gone for 6 months",
            &[],
            &[rule(Fact::DaysSinceSeen, Some(180), None)],
        ),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn facts() -> Facts {
        Facts {
            workspace: Uuid::from_u128(1),
            tier: Tier::Credits,
            days_since_seen: 5,
            days_since_signup: 200,
            paid_idr: 600_000,
            payments: 3,
            days_since_payment: Some(20),
            exports: 8,
            days_since_export: Some(6),
            credits_left: 400,
            credits_used_30d: 120,
            days_to_pass_end: None,
            days_since_pass_end: None,
        }
    }

    fn matching(facts: &Facts) -> Vec<&'static str> {
        presets()
            .into_iter()
            .filter(|preset| preset.audience.has(facts))
            .map(|preset| preset.id)
            .collect()
    }

    #[test]
    fn people_land_in_the_audiences_that_describe_them() {
        assert_eq!(matching(&facts()), ["loyal", "big_spenders"]);
        let gone = Facts {
            days_since_seen: 180,
            ..facts()
        };
        assert_eq!(matching(&gone), ["big_spenders", "gone_6_months"]);
        let almost = Facts {
            days_since_seen: 179,
            ..facts()
        };
        assert_eq!(matching(&almost), ["big_spenders", "slipping_away"]);
        let newcomer = Facts {
            tier: Tier::Trial,
            days_since_signup: 1,
            paid_idr: 0,
            payments: 0,
            days_since_payment: None,
            exports: 1,
            ..facts()
        };
        assert_eq!(matching(&newcomer), ["new", "exported_never_paid"]);
    }

    #[test]
    fn a_rule_about_something_that_never_happened_is_false() {
        let audience = Audience::Segment {
            tiers: vec![],
            rules: vec![Rule {
                fact: Fact::DaysSincePassEnd,
                min: Some(0),
                max: None,
            }],
        };
        assert!(!audience.has(&facts()));
    }

    #[test]
    fn every_preset_is_a_valid_audience_and_mistakes_are_named() {
        assert!(presets().iter().all(|p| p.audience.problem().is_none()));
        let rules = |rules| Audience::Segment {
            tiers: vec![],
            rules,
        };
        let rule = |min, max| Rule {
            fact: Fact::Exports,
            min,
            max,
        };
        for wrong in [
            rules(vec![]),
            rules(vec![rule(None, None)]),
            rules(vec![rule(Some(5), Some(4))]),
            rules(vec![rule(Some(-1), None)]),
            Audience::Chosen { workspaces: vec![] },
        ] {
            assert!(wrong.problem().is_some(), "{wrong:?}");
        }
    }

    #[test]
    fn a_discount_lowers_the_price_and_a_bonus_adds_promo_credits() {
        let discount = Reward::Discount {
            percent: 15,
            items: vec![],
            every_purchase: false,
        };
        let deal = discount
            .deal(ShopItem::CreatorPack, 99_000, 900, 520)
            .unwrap();
        assert_eq!(
            (deal.price_idr, deal.price_usd_cents, deal.promo_credits),
            (84_200, 765, 0)
        );
        let bonus = Reward::PackBonus {
            percent: 50,
            valid_days: 30,
            items: vec![ShopItem::ProPack],
            every_purchase: true,
        };
        assert_eq!(
            bonus.deal(ShopItem::CreatorPack, 99_000, 900, 520),
            None,
            "only the chosen packs"
        );
        let deal = bonus
            .deal(ShopItem::ProPack, 249_000, 1_900, 1_400)
            .unwrap();
        assert_eq!((deal.price_idr, deal.promo_credits), (249_000, 700));
        assert_eq!(deal.worth_idr, 124_500);
        // A pass has no credits to add to.
        assert!(bonus.deal(ShopItem::ProPass, 199_000, 1_900, 0).is_none());
    }

    #[test]
    fn typing_mistakes_in_a_reward_are_caught() {
        let credits = |credits, valid_days| Reward::Credits {
            credits,
            valid_days,
        };
        assert_eq!(credits(50, 30).problem(), None);
        for wrong in [credits(0, 30), credits(50_000, 30), credits(50, 0)] {
            assert!(wrong.problem().is_some());
        }
        let too_much = Reward::Discount {
            percent: 100,
            items: vec![],
            every_purchase: false,
        };
        assert!(too_much.problem().is_some());
        let on_a_pass = Reward::PackBonus {
            percent: 10,
            valid_days: 30,
            items: vec![ShopItem::EditorPass],
            every_purchase: false,
        };
        assert!(on_a_pass.problem().is_some());
    }
}
