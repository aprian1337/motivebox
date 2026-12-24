//! Camera footage from Pexels and Pixabay: searching, and fetching one chosen clip.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use futures_util::future::join_all;
use motivebox_core::error::{MotiveboxError, Result};
use motivebox_core::footage::{FootageClip, FootageFile, FootageSource, interleave};
use reqwest::{Client, RequestBuilder, header};
use secrecy::{ExposeSecret, SecretString};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use tracing::warn;
use url::Url;

use crate::config::{AppConfig, DeploymentMode};
use crate::providers::map_provider_http_error;
use crate::security::{build_http_client, validate_external_base_url};

/// Pixabay asks for this. It also keeps us far from both rate limits.
const KEEP_FOR: Duration = Duration::from_secs(24 * 60 * 60);
const KEEP_ENTRIES: usize = 500;
const PER_PAGE: u32 = 24;
const MAX_QUERY_CHARS: usize = 100;
const MAX_CLIP_BYTES: usize = 60 * 1024 * 1024;

type Found = Arc<Vec<FootageClip>>;

#[derive(Clone)]
pub struct Footage {
    http: Client,
    mode: DeploymentMode,
    libraries: Vec<Library>,
    kept: Arc<Mutex<HashMap<String, (Instant, Found)>>>,
}

#[derive(Clone)]
struct Library {
    source: FootageSource,
    key: SecretString,
    base_url: String,
}

impl Footage {
    /// None until at least one library has a key.
    pub fn from_config(config: &AppConfig) -> Result<Option<Self>> {
        let library = |source, key: &Option<SecretString>, real: &str| {
            key.clone().map(|key| Library {
                source,
                key,
                base_url: match &config.footage_base_url {
                    Some(stand_in) => {
                        format!("{}/{}", stand_in.trim_end_matches('/'), source.as_str())
                    }
                    None => real.to_string(),
                },
            })
        };
        let libraries: Vec<Library> = [
            library(
                FootageSource::Pexels,
                &config.pexels_api_key,
                "https://api.pexels.com",
            ),
            library(
                FootageSource::Pixabay,
                &config.pixabay_api_key,
                "https://pixabay.com",
            ),
        ]
        .into_iter()
        .flatten()
        .collect();
        if libraries.is_empty() {
            return Ok(None);
        }
        let mode = config.provider_network();
        Ok(Some(Self {
            http: build_http_client(mode, Duration::from_secs(120))?,
            mode,
            libraries,
            kept: Arc::default(),
        }))
    }

    pub fn sources(&self) -> Vec<FootageSource> {
        self.libraries.iter().map(|l| l.source).collect()
    }

    /// Asks every library at once. One that fails is left out unless all of them do.
    pub async fn search(&self, query: &str, wide: bool, page: u32) -> Result<Vec<FootageClip>> {
        let query: String = query.trim().chars().take(MAX_QUERY_CHARS).collect();
        let answers = join_all(
            self.libraries
                .iter()
                .map(|library| self.ask(library, Ask::Search(&query, wide, page))),
        )
        .await;
        let mut lists = Vec::new();
        let mut problem = None;
        for answer in answers {
            match answer {
                Ok(found) => lists.push(found.as_ref().clone()),
                Err(err) => {
                    warn!(error = %err, "a footage library did not answer");
                    problem = Some(err);
                }
            }
        }
        match problem {
            Some(err) if lists.is_empty() => Err(err),
            _ => Ok(interleave(lists)),
        }
    }

    /// Looks a clip up again by its id, so that a download address never comes from a browser.
    pub async fn clip(&self, source: FootageSource, source_id: &str) -> Result<FootageClip> {
        let gone = || MotiveboxError::Validation("this clip is no longer available".to_string());
        if source_id.is_empty()
            || source_id.len() > 20
            || !source_id.bytes().all(|b| b.is_ascii_digit())
        {
            return Err(gone());
        }
        let library = self
            .libraries
            .iter()
            .find(|l| l.source == source)
            .ok_or_else(gone)?;
        let found = self.ask(library, Ask::Clip(source_id)).await?;
        found.first().cloned().ok_or_else(gone)
    }

    async fn ask(&self, library: &Library, ask: Ask<'_>) -> Result<Found> {
        let key = format!("{}:{ask:?}", library.source.as_str());
        if let Some((at, found)) = self.kept().get(&key)
            && at.elapsed() < KEEP_FOR
        {
            return Ok(found.clone());
        }
        let found = Arc::new(match library.source {
            FootageSource::Pexels => self.ask_pexels(library, ask).await?,
            FootageSource::Pixabay => self.ask_pixabay(library, ask).await?,
        });
        let mut kept = self.kept();
        if kept.len() >= KEEP_ENTRIES {
            kept.retain(|_, (at, _)| at.elapsed() < KEEP_FOR);
            let oldest = kept
                .iter()
                .min_by_key(|(_, (at, _))| *at)
                .map(|(key, _)| key.clone());
            if let Some(oldest) = oldest.filter(|_| kept.len() >= KEEP_ENTRIES) {
                kept.remove(&oldest);
            }
        }
        kept.insert(key, (Instant::now(), found.clone()));
        Ok(found)
    }

    fn kept(&self) -> std::sync::MutexGuard<'_, HashMap<String, (Instant, Found)>> {
        self.kept
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    async fn ask_pexels(&self, library: &Library, ask: Ask<'_>) -> Result<Vec<FootageClip>> {
        let request = |path: &str| {
            self.http
                .get(format!("{}/v1/videos/{path}", library.base_url))
                .header(header::AUTHORIZATION, library.key.expose_secret())
        };
        match ask {
            Ask::Clip(id) => {
                let video: Option<PexelsVideo> =
                    fetch("pexels", request(&format!("videos/{id}"))).await?;
                Ok(video.map(FootageClip::from).into_iter().collect())
            }
            Ask::Search(query, wide, page) => {
                let orientation = if wide { "landscape" } else { "portrait" };
                let answer: Option<PexelsPage> = fetch(
                    "pexels",
                    request("search").query(&[
                        ("query", query),
                        ("orientation", orientation),
                        ("per_page", &PER_PAGE.to_string()),
                        ("page", &page.to_string()),
                    ]),
                )
                .await?;
                let videos = answer.map(|a| a.videos).unwrap_or_default();
                Ok(videos.into_iter().map(FootageClip::from).collect())
            }
        }
    }

    async fn ask_pixabay(&self, library: &Library, ask: Ask<'_>) -> Result<Vec<FootageClip>> {
        let mut params = vec![
            ("key", library.key.expose_secret().to_string()),
            ("safesearch", "true".to_string()),
        ];
        match ask {
            Ask::Clip(id) => params.push(("id", id.to_string())),
            Ask::Search(query, _, page) => params.extend([
                ("q", query.to_string()),
                // Drawn loops are what Motivebox makes by itself.
                ("video_type", "film".to_string()),
                ("per_page", PER_PAGE.to_string()),
                ("page", page.to_string()),
            ]),
        }
        let request = self
            .http
            .get(format!("{}/api/videos/", library.base_url))
            .query(&params);
        let answer: Option<PixabayPage> = fetch("pixabay", request).await?;
        let hits = answer.map(|a| a.hits).unwrap_or_default();
        Ok(hits.into_iter().map(FootageClip::from).collect())
    }

    /// Downloads the lightest sharp file, or a smaller one when that is too heavy.
    pub async fn download(&self, clip: &FootageClip) -> Result<Vec<u8>> {
        for file in clip.files_to_try() {
            if let Some(bytes) = self.fetch_file(clip.source, file).await? {
                return Ok(bytes);
            }
        }
        Err(MotiveboxError::Validation(
            "this clip is too heavy, choose a shorter one".to_string(),
        ))
    }

    /// None when the file is too heavy.
    async fn fetch_file(
        &self,
        source: FootageSource,
        file: &FootageFile,
    ) -> Result<Option<Vec<u8>>> {
        let name = source.as_str();
        let lost = |err: reqwest::Error| MotiveboxError::provider_transient(name, describe(err));
        let mut url = validate_external_base_url(&file.url, self.mode)?;
        // The shared client follows no redirects, so that each new address can be checked first.
        for _ in 0..4 {
            let mut resp = self.http.get(url.clone()).send().await.map_err(lost)?;
            let status = resp.status();
            if status.is_redirection() {
                url = resp
                    .headers()
                    .get(header::LOCATION)
                    .and_then(|to| to.to_str().ok())
                    .and_then(|to| url.join(to).ok())
                    .ok_or_else(|| {
                        MotiveboxError::provider_permanent(name, "the clip moved to nowhere")
                    })
                    .and_then(|to: Url| validate_external_base_url(to.as_str(), self.mode))?;
                continue;
            }
            if !status.is_success() {
                return Err(map_provider_http_error(name, status, ""));
            }
            if resp
                .content_length()
                .is_some_and(|n| n > MAX_CLIP_BYTES as u64)
            {
                return Ok(None);
            }
            let mut bytes = Vec::new();
            while let Some(chunk) = resp.chunk().await.map_err(lost)? {
                if bytes.len() + chunk.len() > MAX_CLIP_BYTES {
                    return Ok(None);
                }
                bytes.extend_from_slice(&chunk);
            }
            if bytes.get(4..8) != Some(b"ftyp") {
                return Err(MotiveboxError::provider_permanent(
                    name,
                    "the clip is not an MP4",
                ));
            }
            return Ok(Some(bytes));
        }
        Err(MotiveboxError::provider_permanent(
            name,
            "the clip moved too many times",
        ))
    }
}

/// How long an MP4 plays, from its movie header.
pub fn mp4_length_ms(bytes: &[u8]) -> Option<u32> {
    let mut at = 0;
    let (header, end) = loop {
        let size = u32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?) as usize;
        let name = bytes.get(at + 4..at + 8)?;
        let (header, size) = match size {
            // The size follows the name when it needs 64 bits.
            1 => {
                let long = u64::from_be_bytes(bytes.get(at + 8..at + 16)?.try_into().ok()?);
                (16, usize::try_from(long).ok()?)
            }
            0 => (8, bytes.len() - at),
            size => (8, size),
        };
        if size < header {
            return None;
        }
        if name == b"mvhd" {
            break (at + header, at + size);
        }
        // The movie header is the first box inside `moov`.
        at += if name == b"moov" { header } else { size };
    };
    let fields = bytes.get(header..end)?;
    let number = |from: usize| {
        let four = fields.get(from..from + 4)?;
        Some(u32::from_be_bytes(four.try_into().ok()?))
    };
    let (scale, length) = if fields.first()? == &1 {
        let long = fields.get(24..32)?;
        (number(20)?, u64::from_be_bytes(long.try_into().ok()?))
    } else {
        (number(12)?, u64::from(number(16)?))
    };
    let ms = length.checked_mul(1000)?.checked_div(u64::from(scale))?;
    u32::try_from(ms).ok().filter(|ms| *ms > 0)
}

#[derive(Debug, Clone, Copy)]
enum Ask<'a> {
    /// Words, whether the frame is wide, and the page.
    Search(&'a str, bool, u32),
    Clip(&'a str),
}

/// An error without its address, because Pixabay takes the key as part of it.
fn describe(err: reqwest::Error) -> String {
    err.without_url().to_string()
}

/// None when there is nothing under that id.
async fn fetch<T: DeserializeOwned>(
    name: &'static str,
    request: RequestBuilder,
) -> Result<Option<T>> {
    let lost = |err: reqwest::Error| MotiveboxError::provider_transient(name, describe(err));
    let resp = request
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .map_err(lost)?;
    let status = resp.status();
    if status == reqwest::StatusCode::NOT_FOUND {
        return Ok(None);
    }
    if !status.is_success() {
        let text = resp.text().await.unwrap_or_default();
        return Err(map_provider_http_error(name, status, &text));
    }
    resp.json().await.map(Some).map_err(lost)
}

#[derive(Deserialize)]
struct PexelsPage {
    videos: Vec<PexelsVideo>,
}

#[derive(Deserialize)]
struct PexelsVideo {
    id: u64,
    width: u32,
    height: u32,
    url: String,
    image: String,
    duration: u32,
    user: PexelsUser,
    video_files: Vec<PexelsFile>,
}

#[derive(Deserialize)]
struct PexelsUser {
    name: String,
    url: String,
}

#[derive(Deserialize)]
struct PexelsFile {
    file_type: String,
    width: Option<u32>,
    height: Option<u32>,
    link: String,
}

impl From<PexelsVideo> for FootageClip {
    fn from(video: PexelsVideo) -> Self {
        let files: Vec<FootageFile> = video
            .video_files
            .into_iter()
            .filter(|f| f.file_type == "video/mp4")
            .filter_map(|f| {
                Some(FootageFile {
                    url: f.link,
                    width: f.width?,
                    height: f.height?,
                })
            })
            .collect();
        Self {
            source: FootageSource::Pexels,
            source_id: video.id.to_string(),
            title: title_from_page(&video.url),
            page_url: video.url,
            author: video.user.name,
            author_url: video.user.url,
            width: video.width,
            height: video.height,
            duration_ms: video.duration.saturating_mul(1000),
            poster_url: video.image,
            preview_url: smallest(&files),
            files,
        }
    }
}

/// Pexels sends no title, but its page addresses are one: `/video/waves-at-dusk-1448735/`.
fn title_from_page(page_url: &str) -> String {
    let slug = page_url
        .trim_end_matches('/')
        .rsplit('/')
        .next()
        .unwrap_or("");
    let words: Vec<&str> = slug
        .split('-')
        .filter(|word| !word.is_empty() && !word.bytes().all(|b| b.is_ascii_digit()))
        .collect();
    capitalized(&words.join(" "))
}

fn capitalized(text: &str) -> String {
    let mut chars = text.chars();
    chars
        .next()
        .map(|first| first.to_uppercase().chain(chars).collect())
        .unwrap_or_default()
}

fn smallest(files: &[FootageFile]) -> String {
    files
        .iter()
        .min_by_key(|f| f.width * f.height)
        .map(|f| f.url.clone())
        .unwrap_or_default()
}

#[derive(Deserialize)]
struct PixabayPage {
    hits: Vec<PixabayVideo>,
}

#[derive(Deserialize)]
struct PixabayVideo {
    id: u64,
    #[serde(rename = "pageURL")]
    page_url: String,
    tags: String,
    duration: u32,
    videos: PixabaySizes,
    user_id: u64,
    user: String,
}

#[derive(Deserialize)]
struct PixabaySizes {
    large: Option<PixabayFile>,
    medium: Option<PixabayFile>,
    small: Option<PixabayFile>,
    tiny: Option<PixabayFile>,
}

#[derive(Deserialize)]
struct PixabayFile {
    url: String,
    width: u32,
    height: u32,
    #[serde(default)]
    thumbnail: String,
}

impl From<PixabayVideo> for FootageClip {
    fn from(video: PixabayVideo) -> Self {
        let sizes = [
            video.videos.tiny,
            video.videos.small,
            video.videos.medium,
            video.videos.large,
        ];
        // A size that does not exist comes with an empty address.
        let sizes: Vec<PixabayFile> = sizes
            .into_iter()
            .flatten()
            .filter(|f| !f.url.is_empty())
            .collect();
        let (width, height) = sizes.last().map_or((0, 0), |f| (f.width, f.height));
        let poster_url = sizes
            .iter()
            .map(|f| f.thumbnail.clone())
            .find(|t| !t.is_empty())
            .unwrap_or_default();
        let files: Vec<FootageFile> = sizes
            .into_iter()
            .map(|f| FootageFile {
                url: f.url,
                width: f.width,
                height: f.height,
            })
            .collect();
        Self {
            source: FootageSource::Pixabay,
            source_id: video.id.to_string(),
            title: capitalized(&video.tags),
            page_url: video.page_url,
            author_url: format!("https://pixabay.com/users/{}/", video.user_id),
            author: video.user,
            width,
            height,
            duration_ms: video.duration.saturating_mul(1000),
            poster_url,
            preview_url: smallest(&files),
            files,
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn reads_a_pexels_video() {
        let video: PexelsVideo = serde_json::from_value(json!({
            "id": 1448735, "width": 4096, "height": 2160, "duration": 32,
            "url": "https://www.pexels.com/video/video-of-forest-1448735/",
            "image": "https://images.pexels.com/videos/1448735/free-video-1448735.jpg",
            "user": { "id": 574687, "name": "Ruvim Miksanskiy", "url": "https://www.pexels.com/@digitech" },
            "video_files": [
                { "id": 1, "quality": "sd", "file_type": "video/mp4", "width": 640, "height": 338, "link": "https://videos.pexels.com/sd.mp4" },
                { "id": 2, "quality": "hls", "file_type": "application/x-mpegURL", "width": null, "height": null, "link": "https://videos.pexels.com/x.m3u8" },
                { "id": 3, "quality": "hd", "file_type": "video/mp4", "width": 2048, "height": 1080, "link": "https://videos.pexels.com/hd.mp4" }
            ],
            "video_pictures": []
        }))
        .unwrap();
        let clip = FootageClip::from(video);
        assert_eq!(clip.title, "Video of forest");
        assert_eq!(clip.files.len(), 2);
        assert_eq!(clip.preview_url, "https://videos.pexels.com/sd.mp4");
        assert_eq!(
            clip.files_to_try()[0].url,
            "https://videos.pexels.com/hd.mp4"
        );
        assert_eq!(clip.duration_ms, 32_000);
    }

    #[test]
    fn reads_the_length_of_an_mp4() {
        let sized = |name: &[u8; 4], body: &[u8]| {
            let mut out = (body.len() as u32 + 8).to_be_bytes().to_vec();
            out.extend_from_slice(name);
            out.extend_from_slice(body);
            out
        };
        let mut fields = vec![0; 12];
        fields.extend_from_slice(&600u32.to_be_bytes());
        fields.extend_from_slice(&4_260u32.to_be_bytes());
        let moov = sized(b"moov", &sized(b"mvhd", &fields));
        // The header may come after the pictures.
        let file = [sized(b"ftyp", b"isom"), sized(b"mdat", &[7; 50]), moov].concat();
        assert_eq!(mp4_length_ms(&file), Some(7_100));
        assert_eq!(mp4_length_ms(&file[..60]), None);
        assert_eq!(mp4_length_ms(b"not an mp4 at all"), None);
    }

    #[test]
    fn reads_a_pixabay_video_without_its_missing_size() {
        let size = |name: &str, width: u32, height: u32| {
            json!({
                "url": format!("https://cdn.pixabay.com/{name}.mp4"), "width": width, "height": height,
                "size": 1, "thumbnail": format!("https://cdn.pixabay.com/{name}.jpg")
            })
        };
        let video: PixabayVideo = serde_json::from_value(json!({
            "id": 125, "pageURL": "https://pixabay.com/videos/id-125/", "type": "film",
            "tags": "flowers, yellow, blossom", "duration": 12,
            "videos": {
                "large": { "url": "", "width": 0, "height": 0, "size": 0, "thumbnail": "" },
                "medium": size("medium", 1920, 1080),
                "small": size("small", 1280, 720),
                "tiny": size("tiny", 960, 540)
            },
            "user_id": 1281706, "user": "Coverr"
        }))
        .unwrap();
        let clip = FootageClip::from(video);
        assert_eq!((clip.width, clip.height), (1920, 1080));
        assert_eq!(clip.title, "Flowers, yellow, blossom");
        assert_eq!(clip.poster_url, "https://cdn.pixabay.com/tiny.jpg");
        assert_eq!(clip.author_url, "https://pixabay.com/users/1281706/");
    }
}
