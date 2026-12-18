use std::env;
use std::fs;
use std::path::PathBuf;

use anyhow::Context;
use motivebox_core::SceneDocumentV1;
use motivebox_server::openapi_spec;

fn main() -> anyhow::Result<()> {
    let out_dir = env::args()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("../packages/contracts/generated"));

    fs::create_dir_all(&out_dir)
        .with_context(|| format!("failed to create output dir '{}'", out_dir.display()))?;

    let openapi = openapi_spec();
    let openapi_yaml =
        serde_yaml::to_string(&openapi).context("failed to serialize OpenAPI YAML")?;
    fs::write(out_dir.join("openapi.yaml"), openapi_yaml)
        .context("failed to write openapi.yaml")?;

    let scene_schema = SceneDocumentV1::json_schema();
    let scene_json = serde_json::to_string_pretty(&scene_schema)
        .context("failed to serialize SceneDocumentV1 JSON Schema")?;
    fs::write(out_dir.join("scene-document.v1.schema.json"), scene_json)
        .context("failed to write scene-document.v1.schema.json")?;

    println!("Exported schemas to {}", out_dir.display());
    Ok(())
}
