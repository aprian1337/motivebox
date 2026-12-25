//! The homepage shows prices without asking the server, so its copy has to equal what we charge.

use motivebox_core::commerce::{
    FREE_CREDITS_PER_MONTH, Limits, PassPlan, PassTerm, TOP_UP_MAX_IDR, TOP_UP_MAX_USD_CENTS,
    TOP_UP_MIN_IDR, TOP_UP_MIN_USD_CENTS, TOP_UP_STEPS_IDR, TOP_UP_STEPS_USD, TopUpStep,
};
use motivebox_core::credits::{
    BillableOperation as Op, elevenlabs_episode_credits, estimate_operation_credits as credits,
    film_total_credits, typical_episode_credits,
};
use serde_json::{Value, json};

#[test]
fn the_homepage_shows_what_we_charge() {
    let shown: Value = serde_json::from_str(include_str!(
        "../../../../apps/studio/src/content/prices.json"
    ))
    .unwrap();
    let limits = |limits: Limits| {
        json!({
            "projects": limits.projects,
            "characters": limits.characters,
            "seats": limits.seats,
            "storageGb": limits.storage_bytes / 1024_i64.pow(3),
        })
    };
    let plans: Vec<Value> = PassPlan::ALL
        .into_iter()
        .map(|plan| {
            json!({
                "plan": plan.as_str(),
                "price": {
                    "idr": plan.price_idr(PassTerm::Month),
                    "usdCents": plan.price_usd_cents(PassTerm::Month),
                },
                "limits": limits(plan.limits()),
                "credits": plan.credits_per_month(),
                "exportMinutes": plan.render_seconds_per_month() / 60,
            })
        })
        .collect();
    let episodes: Vec<Value> = [1, 3, 5, 10]
        .into_iter()
        .map(|minutes| {
            json!({
                "minutes": minutes,
                "footage": typical_episode_credits(minutes),
                "film": film_total_credits(minutes),
                "elevenlabs": elevenlabs_episode_credits(minutes),
            })
        })
        .collect();
    let steps = |steps: [TopUpStep; 6]| steps.map(|step| [step.from, step.rate]);
    let charged = json!({
        "free": { "credits": FREE_CREDITS_PER_MONTH, "limits": limits(Limits::PAYG) },
        "customScene": credits(Op::CustomScene),
        "shortestClip": credits(Op::SceneClip { seconds: 4 }),
        "plans": plans,
        "topUp": {
            "max": { "idr": TOP_UP_MAX_IDR, "usdCents": TOP_UP_MAX_USD_CENTS },
            "min": { "idr": TOP_UP_MIN_IDR, "usdCents": TOP_UP_MIN_USD_CENTS },
            "stepsIdr": steps(TOP_UP_STEPS_IDR),
            "stepsUsd": steps(TOP_UP_STEPS_USD),
        },
        "episodes": episodes,
    });
    assert!(
        shown == charged,
        "apps/studio/src/content/prices.json should be:\n{charged:#}"
    );
}
