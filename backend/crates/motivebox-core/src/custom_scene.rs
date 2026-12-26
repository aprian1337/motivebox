//! A scene that AI wrote for one moment of one episode. The code never runs here: the preview and
//! the renderer run it in a sandbox that only gives back shapes, or, when it brings its own tools, in
//! a browser page that is cut off from everything else.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

pub const MAX_REQUEST_CHARS: usize = 600;
pub const MAX_CODE_CHARS: usize = 40_000;
pub const MAX_PACKAGES: usize = 200;
pub const MAX_CONTROLS: usize = 12;
pub const MAX_CONTROL_CHARS: usize = 200;

/// Everything somebody needs to know to write a scene. `prelude.ts` holds what it describes.
pub const CUSTOM_SCENE_GUIDE: &str = include_str!("custom_scene_guide.md");

/// What changes when the footage of the scene stays visible behind the drawing.
pub const OVER_FOOTAGE_GUIDE: &str = "\
This scene is drawn over real footage, which plays behind it and is not yours to draw. Leave the \
background out: no full-size rectangle, no sky, no floor. Everything you do not paint shows the \
film.\n\
- Add what the camera cannot see: a pulse, a path, a measure, a glow inside a thing, a line that \
goes flat. The film shows that it is real and the drawing shows what happens.\n\
- The pictures you get back show both together. Put each mark on the thing it is about, and move it \
when it misses. Footage moves, so prefer marks that are right in the whole area of a thing to ones \
that must hit a point.\n\
- Keep at least two thirds of the film free. Type goes where the film is calm, in a color that is \
light, with a `glow` of a dark color behind it.\n\
- One decisive change, on its word.";

/// Takes the place of the layout of a scene while it is set.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct CustomScene {
    /// What the creator asked for.
    #[schemars(length(min = 1, max = 600))]
    pub request: String,
    /// JavaScript with a function `draw(t)`, or a module that exports a function which returns it.
    #[schemars(length(min = 1, max = 40000))]
    pub code: String,
    /// What the creator can change without asking anybody.
    #[serde(default)]
    pub controls: Vec<SceneControl>,
    /// Drawn on top of the footage of the scene, which stays visible behind it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub over: bool,
    /// The packages that the code imports, together with those of the world.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tools: Option<SceneTools>,
    /// What can be heard in it, for whoever lays the sounds.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub happens: Vec<Happening>,
}

/// Something that the picture does at one instant.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Happening {
    pub at_ms: u32,
    #[schemars(length(max = 200))]
    pub what: String,
}

/// npm packages in one file, exactly as they were when the scene was made.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SceneTools {
    pub asset_id: Uuid,
    #[schemars(length(max = 200))]
    pub packages: Vec<ToolPackage>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ToolPackage {
    pub name: String,
    pub version: String,
    /// As the package states it, such as `MIT`.
    pub license: String,
}

/// Whether code brings its own tools and so needs a browser page of its own. The same rule as
/// `isOpenScene` in `isOpen.ts`.
pub fn is_open(code: &str) -> bool {
    let word = |line: &str, word: &str| {
        line.strip_prefix(word)
            .is_some_and(|rest| !rest.starts_with(|c: char| c.is_alphanumeric() || c == '_'))
    };
    code.lines().map(str::trim_start).any(|line| {
        word(line, "import")
            || line.strip_prefix("export").is_some_and(|rest| {
                rest.starts_with(char::is_whitespace) && word(rest.trim_start(), "default")
            })
    }) || code.match_indices("import").any(|(at, _)| {
        !code[..at].ends_with(|c: char| c.is_alphanumeric() || c == '_')
            && code[at + 6..].trim_start().starts_with('(')
    })
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SceneControl {
    /// The name the code reads it by, as `scene.set.key`.
    pub key: String,
    pub label: String,
    pub kind: ControlKind,
    #[schemars(length(max = 200))]
    pub value: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, JsonSchema, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ControlKind {
    Text,
    Number,
    /// `#RRGGBB`, or `bg`, `ink`, `accent` or `highlight` for a color of the episode.
    Color,
}

impl CustomScene {
    /// What is wrong with it, as far as that can be told without running it.
    pub fn problem(&self) -> Option<String> {
        let between = |text: &str, max: usize| (1..=max).contains(&text.trim().chars().count());
        if !between(&self.request, MAX_REQUEST_CHARS) {
            return Some(format!(
                "a request has between 1 and {MAX_REQUEST_CHARS} characters"
            ));
        }
        if !between(&self.code, MAX_CODE_CHARS) {
            return Some(format!(
                "code has between 1 and {MAX_CODE_CHARS} characters"
            ));
        }
        if self
            .tools
            .as_ref()
            .is_some_and(|t| t.packages.len() > MAX_PACKAGES)
        {
            return Some(format!("at most {MAX_PACKAGES} packages"));
        }
        if self.controls.len() > MAX_CONTROLS {
            return Some(format!("at most {MAX_CONTROLS} controls"));
        }
        for (i, control) in self.controls.iter().enumerate() {
            if self.controls[..i].iter().any(|c| c.key == control.key) {
                return Some(format!("two controls are called '{}'", control.key));
            }
            if let Some(problem) = control.problem() {
                return Some(format!("control '{}': {problem}", control.key));
            }
        }
        None
    }
}

impl SceneControl {
    fn problem(&self) -> Option<&'static str> {
        let mut key = self.key.chars();
        if !key.next().is_some_and(|c| c.is_ascii_alphabetic())
            || !key.all(|c| c.is_ascii_alphanumeric() || c == '_')
            || self.key.len() > 40
        {
            return Some("a key is one short word of letters and digits");
        }
        if self.label.trim().is_empty() || self.label.chars().count() > 60 {
            return Some("a label has between 1 and 60 characters");
        }
        if self.value.chars().count() > MAX_CONTROL_CHARS {
            return Some("the value is too long");
        }
        match self.kind {
            ControlKind::Text => None,
            ControlKind::Number => match self.value.trim().parse::<f64>() {
                Ok(number) if number.is_finite() => None,
                _ => Some("the value is not a number"),
            },
            ControlKind::Color => {
                let hex = self.value.strip_prefix('#');
                let ok = hex.map_or(
                    ["bg", "ink", "accent", "highlight"].contains(&self.value.as_str()),
                    |digits| digits.len() == 6 && digits.chars().all(|c| c.is_ascii_hexdigit()),
                );
                (!ok).then_some("the value is not a color")
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scene(controls: Vec<(&str, ControlKind, &str)>) -> CustomScene {
        CustomScene {
            request: "Trees turn into stars".to_string(),
            code: "function draw(t) { return []; }".to_string(),
            controls: controls
                .into_iter()
                .map(|(key, kind, value)| SceneControl {
                    key: key.to_string(),
                    label: key.to_string(),
                    kind,
                    value: value.to_string(),
                })
                .collect(),
            over: false,
            tools: None,
            happens: vec![],
        }
    }

    #[test]
    fn code_with_tools_of_its_own_is_told_from_shapes() {
        for open in [
            "import * as THREE from \"three\";",
            "const a = 1;\n  import{ geoPath } from 'd3';",
            "export default async function ({ stage }) {}",
            "const three = await import(\"three\");",
        ] {
            assert!(is_open(open), "{open}");
        }
        for shapes in [
            "function draw(t) { return []; }",
            "const important = 1;\nimportant.x = 2;",
            "// what we import\nconst exported = 1;",
            "export function whale() {}",
        ] {
            assert!(!is_open(shapes), "{shapes}");
        }
    }

    #[test]
    fn controls_hold_what_their_kind_says() {
        use ControlKind::{Color, Number, Text};
        let good = scene(vec![
            ("title", Text, ""),
            ("count", Number, "13.8"),
            ("sky", Color, "#0a1B2c"),
            ("tree", Color, "accent"),
        ]);
        assert_eq!(good.problem(), None);
        for bad in [
            ("n", Number, "many"),
            ("n", Number, "inf"),
            ("c", Color, "red"),
            ("c", Color, "#12345"),
            ("a b", Text, "x"),
            ("1a", Text, "x"),
            ("", Text, "x"),
        ] {
            assert!(scene(vec![bad]).problem().is_some(), "{bad:?}");
        }
        assert!(
            scene(vec![("a", Text, "x"), ("a", Text, "y")])
                .problem()
                .is_some()
        );
    }
}
