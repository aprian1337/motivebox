//! The public OpenAPI file: the part of the API that keys can use, as other programs see it.

use std::collections::BTreeSet;

use axum::http::Method;
use serde_json::{Value, json};

use crate::auth::is_developer_route;
use crate::openapi_spec;

/// What any request with a key can be told, whatever it asks for.
const COMMON_ERRORS: [(&str, &str); 4] = [
    ("401", "The key is missing or was deleted"),
    (
        "402",
        "Not enough credits, over the plan's limit, or the project is archived",
    ),
    ("403", "A key may not do this"),
    ("429", "More than 120 requests in a minute"),
];

pub fn developer_spec() -> Value {
    let mut spec = json!(openapi_spec());
    spec["info"] = json!({
        "title": "Motivebox API",
        "version": "1",
        "description": "Make episodes from your own programs. Owners and admins create a key in Studio, under Workspace. The guide is at /developers.",
    });
    // Relative to where this file was loaded from.
    spec["servers"] = json!([{ "url": "/" }]);
    if let Some(paths) = spec["paths"].as_object_mut() {
        paths.retain(|path, routes| {
            let Some(routes) = routes.as_object_mut() else {
                return false;
            };
            routes.retain(|method, _| {
                method
                    .to_uppercase()
                    .parse::<Method>()
                    .is_ok_and(|method| is_developer_route(&method, path))
            });
            for route in routes.values_mut() {
                route["tags"] = json!([group(path)]);
                for (status, why) in COMMON_ERRORS {
                    if route["responses"][status].is_null() {
                        route["responses"][status] = json!({
                            "description": why,
                            "content": { "application/json": {
                                "schema": { "$ref": "#/components/schemas/ErrorBody" }
                            } },
                        });
                    }
                }
            }
            !routes.is_empty()
        });
    }
    let used = used_schemas(&spec);
    if let Some(schemas) = spec["components"]["schemas"].as_object_mut() {
        schemas.retain(|name, _| used.contains(name));
    }
    spec["components"]["securitySchemes"] =
        json!({ "key": { "type": "http", "scheme": "bearer" } });
    spec["security"] = json!([{ "key": [] }]);
    spec
}

fn group(path: &str) -> &'static str {
    match path.split('/').nth(3) {
        Some("projects") => "Projects",
        Some("videos") => "Episodes",
        Some("jobs" | "events") => "Jobs",
        _ => "Credits and costs",
    }
}

/// The schemas that the paths lead to, also through other schemas.
fn used_schemas(spec: &Value) -> BTreeSet<String> {
    let mut used = BTreeSet::new();
    let mut open = vec![&spec["paths"]];
    while let Some(value) = open.pop() {
        match value {
            Value::Object(fields) => open.extend(fields.values()),
            Value::Array(items) => open.extend(items),
            Value::String(text) => {
                if let Some(name) = text.strip_prefix("#/components/schemas/")
                    && used.insert(name.to_string())
                {
                    open.push(&spec["components"]["schemas"][name]);
                }
            }
            _ => {}
        }
    }
    used
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_public_file_explains_every_request_and_nothing_else() {
        let spec = developer_spec();
        for (path, routes) in spec["paths"].as_object().unwrap() {
            for (method, route) in routes.as_object().unwrap() {
                assert!(
                    route["summary"].is_string(),
                    "{method} {path} has no summary"
                );
                assert!(route["responses"]["401"].is_object());
            }
        }
        let schemas = spec["components"]["schemas"].as_object().unwrap();
        for name in used_schemas(&spec) {
            assert!(schemas.contains_key(&name), "{name} is missing");
        }
        for private in ["AdminWallet", "LoginRequest", "CreatedApiKey"] {
            assert!(!schemas.contains_key(private), "{private} is public");
        }
    }
}
