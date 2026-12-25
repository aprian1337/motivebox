//! Wikimedia Commons and the NASA library. Every file there has terms of its own, so a find only
//! gets through when they allow earning money with it and changing it: public domain, CC0 or CC BY.
//! CC BY-SA stays out, because it would put its terms on the whole video.

use std::collections::HashMap;

use super::*;
use motivebox_core::footage::FootageLicence;

/// Many finds fall out for their licence, so more are asked for.
const COMMONS_PAGE: u32 = 50;
const POSTER_PX: u32 = 500;
/// One of the widths that Wikimedia keeps ready.
const COMMONS_PHOTO_PX: u32 = 1920;
/// Archives hold whole films. A clip keeps its first minute, so longer ones are mostly waste.
const LONGEST_SOURCE_MS: u32 = 300_000;
const MAX_NAME_CHARS: usize = 80;
const NASA_RULES: &str = "https://www.nasa.gov/nasa-brand-center/images-and-media/";

/// Beginnings of words that NASA has pictures of. For anything else it answers with people in
/// meetings.
const SPACE_WORDS: [&str; 44] = [
    "space",
    "planet",
    "moon",
    "lunar",
    "mars",
    "martian",
    "jupiter",
    "saturn",
    "venus",
    "mercury",
    "uranus",
    "neptune",
    "pluto",
    "earth",
    "satellit",
    "rocket",
    "launch",
    "astronaut",
    "galax",
    "nebula",
    "star",
    "sun",
    "solar",
    "comet",
    "asteroid",
    "meteor",
    "orbit",
    "telescop",
    "hubble",
    "webb",
    "cosmo",
    "cosmic",
    "universe",
    "hurricane",
    "aurora",
    "glacier",
    "eclipse",
    "bulan",
    "bumi",
    "bintang",
    "matahari",
    "antariksa",
    "roket",
    "galaksi",
];

pub(super) fn is_about_space(words: &str) -> bool {
    words
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .any(|word| {
            SPACE_WORDS.iter().any(|start| {
                // Short ones begin too many other words: start, sunday, marsh.
                word.strip_prefix(start)
                    .is_some_and(|rest| start.len() > 4 || matches!(rest, "" | "s"))
            })
        })
}

pub(super) fn is_nasa_id(id: &str) -> bool {
    (1..=120).contains(&id.len())
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b" _-.".contains(&b))
}

impl Footage {
    pub(super) async fn ask_commons(
        &self,
        library: &Library,
        photos: bool,
        ask: Ask<'_>,
    ) -> Result<Vec<FootageClip>> {
        let mut params =
            vec![
            ("action", "query".to_string()),
            ("format", "json".to_string()),
            ("formatversion", "2".to_string()),
            ("prop", "videoinfo".to_string()),
            ("viprop", "url|size|mime|extmetadata|derivatives".to_string()),
            ("viurlwidth", POSTER_PX.to_string()),
            (
                "viextmetadatafilter",
                "License|LicenseShortName|LicenseUrl|Artist|Attribution|Restrictions|ObjectName"
                    .to_string(),
            ),
        ];
        match ask {
            Ask::One(id) => params.push(("pageids", id.to_string())),
            Ask::Search { words, page, .. } => {
                let kind = if photos { "bitmap" } else { "video" };
                params.extend([
                    ("generator", "search".to_string()),
                    ("gsrnamespace", "6".to_string()),
                    (
                        "gsrsearch",
                        format!("filetype:{kind} {}", plain_words(words)),
                    ),
                    ("gsrlimit", COMMONS_PAGE.to_string()),
                    ("gsroffset", ((page - 1) * COMMONS_PAGE).to_string()),
                ]);
            }
        }
        let request = self
            .http
            .get(format!("{}/w/api.php", library.base_url))
            .header(header::USER_AGENT, &self.agent)
            .query(&params);
        let answer: Option<CommonsAnswer> = fetch("commons", request).await?;
        let mut pages = answer.unwrap_or_default().query.unwrap_or_default().pages;
        // The pages come sorted by id, their place in the search stands beside them.
        pages.sort_by_key(|page| page.index);
        Ok(pages
            .into_iter()
            .filter_map(CommonsPage::into_clip)
            .filter(|clip| clip.still == photos)
            .collect())
    }

    pub(super) async fn ask_nasa(
        &self,
        library: &Library,
        ask: Ask<'_>,
    ) -> Result<Vec<FootageClip>> {
        let params = match ask {
            Ask::One(id) => vec![("nasa_id", id.to_string())],
            Ask::Search { words, page, .. } => vec![
                ("q", words.to_string()),
                ("page", page.to_string()),
                ("page_size", PER_PAGE.to_string()),
            ],
        };
        let request = self
            .http
            .get(format!("{}/search", library.base_url))
            .query(&[("media_type", "image")])
            .query(&params);
        let answer: Option<NasaAnswer> = fetch("nasa", request).await?;
        Ok(answer
            .map(|a| a.collection.items)
            .unwrap_or_default()
            .into_iter()
            .filter_map(NasaItem::into_clip)
            .collect())
    }
}

/// Without the signs that mean something to the search of Commons.
fn plain_words(text: &str) -> String {
    text.split(|c: char| !c.is_alphanumeric() && c != '\'')
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

/// The words of a piece of HTML, on one line.
fn text_of(html: &str) -> String {
    let mut text = String::new();
    let mut inside = false;
    for c in html.chars() {
        match c {
            '<' => inside = true,
            '>' => {
                inside = false;
                text.push(' ');
            }
            c if !inside => text.push(c),
            _ => {}
        }
    }
    let text = text
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#039;", "'")
        .replace("&nbsp;", " ")
        .replace("&lt;", "")
        .replace("&gt;", "");
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    line.replace(" ,", ",").replace(" .", ".")
}

fn shortened(text: String) -> String {
    if text.chars().count() <= MAX_NAME_CHARS {
        return text;
    }
    let cut: String = text.chars().take(MAX_NAME_CHARS).collect();
    format!("{}...", cut.trim_end())
}

/// The first web address in a piece of HTML.
fn link_in(html: &str) -> Option<String> {
    let (_, rest) = html.split_once("href=\"")?;
    let (link, _) = rest.split_once('"')?;
    let link = match link.strip_prefix("//") {
        Some(bare) => format!("https://{bare}"),
        None => link.replace("&amp;", "&"),
    };
    link.starts_with("https://").then_some(link)
}

#[derive(Default, Deserialize)]
struct CommonsAnswer {
    query: Option<CommonsQuery>,
}

#[derive(Default, Deserialize)]
struct CommonsQuery {
    #[serde(default)]
    pages: Vec<CommonsPage>,
}

#[derive(Deserialize)]
struct CommonsPage {
    #[serde(default)]
    pageid: u64,
    #[serde(default)]
    title: String,
    #[serde(default)]
    index: u32,
    #[serde(default)]
    videoinfo: Vec<CommonsFile>,
}

#[derive(Deserialize)]
struct CommonsFile {
    url: String,
    #[serde(default)]
    thumburl: String,
    descriptionurl: String,
    #[serde(default)]
    mime: String,
    #[serde(default)]
    width: u32,
    #[serde(default)]
    height: u32,
    /// In seconds, only for what plays.
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    extmetadata: HashMap<String, CommonsField>,
    #[serde(default)]
    derivatives: Vec<CommonsDerivative>,
}

#[derive(Deserialize)]
struct CommonsField {
    /// Text most of the time, a number now and then.
    value: serde_json::Value,
}

#[derive(Deserialize)]
struct CommonsDerivative {
    src: String,
    #[serde(rename = "type", default)]
    kind: String,
    #[serde(default)]
    width: u32,
    #[serde(default)]
    height: u32,
}

impl CommonsFile {
    fn field(&self, name: &str) -> &str {
        self.extmetadata
            .get(name)
            .and_then(|field| field.value.as_str())
            .map(str::trim)
            .unwrap_or_default()
    }

    /// None for terms that forbid money or changes, that spread to the video, or that are unclear.
    fn licence(&self) -> Option<FootageLicence> {
        // Rights beside the copyright, such as those of a person or a trademark.
        if !self.field("Restrictions").is_empty() {
            return None;
        }
        let code = self.field("License").to_lowercase();
        let version = code.strip_prefix("cc-by-");
        let credit_needed = version.is_some_and(|v| v.starts_with(|c: char| c.is_ascii_digit()));
        if !credit_needed && !matches!(code.as_str(), "pd" | "cc0") {
            return None;
        }
        let url = self.field("LicenseUrl");
        let url = match url.strip_prefix("http://") {
            Some(rest) => format!("https://{rest}"),
            None if url.starts_with("https://") => url.to_string(),
            // The page of the file says why it is in the public domain.
            None if credit_needed => return None,
            None => self.descriptionurl.clone(),
        };
        let name = text_of(self.field("LicenseShortName"));
        Some(FootageLicence {
            licence_name: if name.is_empty() {
                "Public domain".to_string()
            } else {
                name
            },
            licence_url: url,
            credit_needed,
        })
    }

    fn photo_files(&self) -> Vec<FootageFile> {
        let mut files = Vec::new();
        // The address of a small version names its width, and other widths work the same way.
        let small = format!("/{POSTER_PX}px-");
        if self.width > COMMONS_PHOTO_PX && self.thumburl.contains(&small) {
            let (width, height) = fit(self.width, self.height, COMMONS_PHOTO_PX, u32::MAX);
            files.push(FootageFile {
                url: self
                    .thumburl
                    .replace(&small, &format!("/{COMMONS_PHOTO_PX}px-")),
                width,
                height,
            });
        }
        files.push(FootageFile {
            url: self.url.clone(),
            width: self.width,
            height: self.height,
        });
        files
    }

    fn clip_files(&self) -> Vec<FootageFile> {
        let mut files: Vec<FootageFile> = self
            .derivatives
            .iter()
            .filter(|d| d.kind.starts_with("video/webm") || d.kind.starts_with("video/mp4"))
            .filter(|d| d.width > 0 && d.src.starts_with("http"))
            .map(|d| FootageFile {
                url: d.src.clone(),
                width: d.width,
                height: d.height,
            })
            .collect();
        if files.is_empty() && matches!(self.mime.as_str(), "video/webm" | "video/mp4") {
            files.push(FootageFile {
                url: self.url.clone(),
                width: self.width,
                height: self.height,
            });
        }
        files
    }
}

impl CommonsPage {
    fn into_clip(self) -> Option<FootageClip> {
        let file = self.videoinfo.into_iter().next()?;
        let licence = file.licence()?;
        let still = match file.mime.as_str() {
            "image/jpeg" | "image/png" | "image/webp" => true,
            kind if kind.starts_with("video/") || kind == "application/ogg" => false,
            _ => return None,
        };
        let duration_ms = if still {
            0
        } else {
            let ms = (file.duration? * 1000.0) as u32;
            if ms > LONGEST_SOURCE_MS {
                return None;
            }
            ms.min(motivebox_core::footage::MAX_CLIP_MS)
        };
        let files = if still {
            file.photo_files()
        } else {
            file.clip_files()
        };
        let wanted = text_of(file.field("Attribution"));
        let artist = file.field("Artist");
        let author = if wanted.is_empty() {
            text_of(artist)
        } else {
            wanted
        };
        // Nobody to name, although the licence asks for it.
        if author.is_empty() && licence.credit_needed {
            return None;
        }
        let name = self.title.strip_prefix("File:").unwrap_or(&self.title);
        let name = name.rsplit_once('.').map_or(name, |(name, _)| name);
        Some(FootageClip {
            source: FootageSource::Commons,
            source_id: self.pageid.to_string(),
            title: shortened(name.replace('_', " ")),
            author: if author.is_empty() {
                "Unknown author".to_string()
            } else {
                shortened(author)
            },
            author_url: link_in(artist).unwrap_or_else(|| file.descriptionurl.clone()),
            page_url: file.descriptionurl,
            licence,
            width: file.width,
            height: file.height,
            duration_ms,
            still,
            preview_url: if still {
                file.thumburl.clone()
            } else {
                smallest(&files)
            },
            poster_url: file.thumburl,
            files,
        })
    }
}

#[derive(Deserialize)]
struct NasaAnswer {
    collection: NasaCollection,
}

#[derive(Deserialize)]
struct NasaCollection {
    #[serde(default)]
    items: Vec<NasaItem>,
}

#[derive(Deserialize)]
struct NasaItem {
    #[serde(default)]
    data: Vec<NasaData>,
    #[serde(default)]
    links: Vec<NasaLink>,
}

#[derive(Deserialize)]
struct NasaData {
    nasa_id: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    photographer: Option<String>,
    #[serde(default)]
    secondary_creator: Option<String>,
}

#[derive(Deserialize)]
struct NasaLink {
    href: String,
    #[serde(default)]
    rel: String,
    #[serde(default)]
    width: Option<u32>,
    #[serde(default)]
    height: Option<u32>,
}

impl NasaItem {
    /// None for pictures that somebody else owns, and for portraits: the likeness of an astronaut may
    /// not be used to earn money.
    fn into_clip(self) -> Option<FootageClip> {
        let data = self.data.into_iter().next()?;
        if !is_nasa_id(&data.nasa_id) {
            return None;
        }
        let said = format!(
            "{} {} {}",
            data.title,
            data.description,
            data.secondary_creator.as_deref().unwrap_or_default()
        )
        .to_lowercase();
        let title = data.title.to_lowercase();
        if ["copyright", "©", "getty"].iter().any(|w| said.contains(w))
            || ["portrait", "crew"].iter().any(|w| title.contains(w))
        {
            return None;
        }
        // The search still answers with old addresses now and then.
        let secure = |href: &str| {
            href.replacen(
                "http://images-assets.nasa.gov",
                "https://images-assets.nasa.gov",
                1,
            )
        };
        let files: Vec<FootageFile> = self
            .links
            .iter()
            .filter(|link| link.rel != "preview")
            .filter(|link| {
                let end = link.href.to_lowercase();
                [".jpg", ".jpeg", ".png"].iter().any(|e| end.ends_with(e))
            })
            .filter_map(|link| {
                Some(FootageFile {
                    url: secure(&link.href),
                    width: link.width?,
                    height: link.height?,
                })
            })
            .collect();
        let largest = files.iter().max_by_key(|f| f.width)?.clone();
        let poster = self
            .links
            .iter()
            .find(|link| link.rel == "preview")
            .map_or_else(|| smallest(&files), |link| secure(&link.href));
        let page_url =
            format!("https://images.nasa.gov/details/{}", data.nasa_id).replace(' ', "%20");
        let author = data
            .secondary_creator
            .or(data.photographer)
            .map(|name| text_of(&name))
            .filter(|name| !name.is_empty())
            .unwrap_or_else(|| "NASA".to_string());
        Some(FootageClip {
            source: FootageSource::Nasa,
            source_id: data.nasa_id,
            title: shortened(text_of(&data.title)),
            author: shortened(author),
            author_url: page_url.clone(),
            page_url,
            licence: FootageLicence {
                licence_name: "NASA media rules".to_string(),
                licence_url: NASA_RULES.to_string(),
                credit_needed: true,
            },
            width: largest.width,
            height: largest.height,
            duration_ms: 0,
            still: true,
            poster_url: poster.clone(),
            preview_url: poster,
            files,
        })
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn page(license: &str, more: serde_json::Value) -> Option<FootageClip> {
        let mut fields = json!({
            "License": { "value": license, "source": "commons-templates", "hidden": "" },
            "LicenseShortName": { "value": license.to_uppercase() },
            "LicenseUrl": { "value": "http://creativecommons.org/licenses/by/4.0" },
            "Artist": { "value": "<a href=\"//commons.wikimedia.org/wiki/User:Ana\" title=\"User:Ana\">Ana &amp; Sons</a>" }
        });
        for (key, value) in more.as_object().unwrap() {
            fields[key] = json!({ "value": value });
        }
        serde_json::from_value::<CommonsPage>(json!({
            "pageid": 77, "ns": 6, "title": "File:Waves_at_dusk.webm", "index": 2,
            "videoinfo": [{
                "url": "https://upload.wikimedia.org/a/ab/Waves_at_dusk.webm",
                "thumburl": "https://upload.wikimedia.org/thumb/a/ab/Waves_at_dusk.webm/500px--Waves_at_dusk.webm.jpg",
                "descriptionurl": "https://commons.wikimedia.org/wiki/File:Waves_at_dusk.webm",
                "mime": "video/webm", "size": 9_000_000, "width": 3840, "height": 2160, "duration": 71.4,
                "extmetadata": fields,
                "derivatives": [
                    { "src": "https://upload.wikimedia.org/a/ab/Waves_at_dusk.webm", "type": "video/webm; codecs=\"vp9\"", "width": 3840, "height": 2160 },
                    { "src": "https://upload.wikimedia.org/t/Waves.1080p.vp9.webm", "type": "video/webm; codecs=\"vp9, opus\"", "transcodekey": "1080p.vp9.webm", "width": 1920, "height": 1080 },
                    { "src": "https://upload.wikimedia.org/t/Waves.144p.mjpeg.mov", "type": "video/quicktime", "width": 256, "height": 144 }
                ]
            }]
        }))
        .unwrap()
        .into_clip()
    }

    #[test]
    fn only_terms_that_allow_earning_and_editing_get_through() {
        let clip = page("cc-by-4.0", json!({})).unwrap();
        assert_eq!(
            (clip.title.as_str(), clip.author.as_str()),
            ("Waves at dusk", "Ana & Sons")
        );
        assert_eq!(
            clip.author_url,
            "https://commons.wikimedia.org/wiki/User:Ana"
        );
        assert_eq!(
            clip.licence.licence_url,
            "https://creativecommons.org/licenses/by/4.0"
        );
        assert!(clip.licence.credit_needed && !clip.still);
        assert_eq!(clip.duration_ms, 60_000);
        assert_eq!(clip.files.len(), 2);
        assert!(clip.files_to_try()[0].url.ends_with("1080p.vp9.webm"));

        for free in ["cc0", "pd"] {
            assert!(
                !page(free, json!({ "Artist": "" }))
                    .unwrap()
                    .licence
                    .credit_needed
            );
        }
        for refused in [
            "cc-by-sa-4.0",
            "cc-by-nc-2.0",
            "cc-by-nd-4.0",
            "gfdl",
            "",
            "cc-by-sa-3.0,gfdl",
        ] {
            assert!(page(refused, json!({})).is_none(), "{refused}");
        }
        assert!(page("cc-by-4.0", json!({ "Artist": "" })).is_none());
        assert!(page("cc-by-4.0", json!({ "Restrictions": "trademarked" })).is_none());
    }

    #[test]
    fn a_nasa_picture_of_somebody_else_stays_out() {
        let item = |title: &str, description: &str| {
            serde_json::from_value::<NasaItem>(json!({
                "href": "https://images-assets.nasa.gov/image/PIA04499/collection.json",
                "data": [{ "center": "JPL", "nasa_id": "PIA04499", "media_type": "image", "title": title,
                    "description": description, "secondary_creator": "NASA/JPL" }],
                "links": [
                    { "href": "http://images-assets.nasa.gov/image/PIA04499/PIA04499~orig.jpg", "rel": "canonical", "render": "image", "width": 2736, "height": 1836 },
                    { "href": "http://images-assets.nasa.gov/image/PIA04499/PIA04499~medium.jpg", "rel": "alternate", "render": "image", "width": 1280, "height": 858 },
                    { "href": "http://images-assets.nasa.gov/image/PIA04499/PIA04499~thumb.jpg", "rel": "preview", "render": "image", "width": 640, "height": 429 }
                ]
            }))
            .unwrap()
            .into_clip()
        };
        let clip = item("Saturn", "Rings").unwrap();
        assert!(
            clip.files_to_try()[0].url.starts_with("https://")
                && clip.poster_url.contains("~thumb")
        );
        assert_eq!((clip.width, clip.author.as_str()), (2736, "NASA/JPL"));
        assert!(item("Saturn", "Copyright ESO").is_none());
        assert!(item("Official portrait", "").is_none());
    }

    #[test]
    fn nasa_is_asked_about_space_only() {
        for yes in [
            "the moon at night",
            "Hubble telescope",
            "star",
            "bulan purnama",
        ] {
            assert!(is_about_space(yes), "{yes}");
        }
        for no in [
            "runner in the rain",
            "start line",
            "sunday market",
            "earthy",
        ] {
            assert_eq!(is_about_space(no), no == "earthy", "{no}");
        }
    }
}
