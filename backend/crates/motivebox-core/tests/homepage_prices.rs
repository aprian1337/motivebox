//! The homepage shows prices without asking the server, so its copy has to equal what we charge.

use motivebox_core::commerce::{CreditPack, PassPlan, PassTerm, TRIAL_CREDITS};
use motivebox_core::credits::{
    BillableOperation as Op, elevenlabs_episode_credits, estimate_operation_credits as credits,
    film_episode_credits, typical_episode_credits,
};
use serde_json::{Value, json};

#[test]
fn the_homepage_shows_what_we_charge() {
    let shown: Value = serde_json::from_str(include_str!(
        "../../../../apps/studio/src/content/prices.json"
    ))
    .unwrap();
    let packs: Vec<Value> = CreditPack::ALL
        .into_iter()
        .map(|pack| {
            json!({
                "name": pack.name(),
                "credits": pack.credits(),
                "price": { "idr": pack.price_idr(), "usdCents": pack.price_usd_cents() },
            })
        })
        .collect();
    let passes: Vec<Value> = PassPlan::ALL
        .into_iter()
        .map(|plan| {
            let limits = plan.limits();
            json!({
                "plan": plan.as_str(),
                "price": {
                    "idr": plan.price_idr(PassTerm::Month),
                    "usdCents": plan.price_usd_cents(PassTerm::Month),
                },
                "projects": limits.projects,
                "seats": limits.seats,
                "storageGb": limits.storage_bytes / 1024_i64.pow(3),
                "exportMinutes": plan.render_seconds_per_month() / 60,
                "aiEdits": plan.ai_edits_per_month(),
                "packBonusPercent": plan.pack_bonus_percent(),
            })
        })
        .collect();
    let episodes: Vec<Value> = [1, 3, 5, 10]
        .into_iter()
        .map(|minutes| {
            let seconds = minutes * 60;
            let steps = json!({
                "research": credits(Op::TopicResearch),
                "script": credits(Op::ScriptAndHooks { seconds }),
                "scenes": credits(Op::ScenePlan { seconds }),
                "footage": credits(Op::FootageMatch { seconds }),
                "titles": credits(Op::PublishKit),
                "export": credits(Op::PaygExport1080p { duration_sec: seconds }),
            });
            let sum: i64 = steps
                .as_object()
                .unwrap()
                .values()
                .filter_map(Value::as_i64)
                .sum();
            assert_eq!(sum, typical_episode_credits(minutes));
            json!({
                "minutes": minutes,
                "steps": steps,
                "film": film_episode_credits(minutes),
                "elevenlabs": elevenlabs_episode_credits(minutes),
            })
        })
        .collect();
    let charged = json!({
        "trialCredits": TRIAL_CREDITS,
        "customScene": credits(Op::CustomScene),
        "shortestClip": credits(Op::SceneClip { seconds: 4 }),
        "packs": packs,
        "passes": passes,
        "episodes": episodes,
    });
    assert!(
        shown == charged,
        "apps/studio/src/content/prices.json should be:\n{charged:#}"
    );
}
