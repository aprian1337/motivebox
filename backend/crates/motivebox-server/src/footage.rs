//! Camera footage and photos: searching, and fetching one chosen find. Wikimedia Commons and NASA
//! need no key, so there is always something to search. Pexels and Pixabay join when they have one.

mod archives;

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
const MAX_PHOTO_BYTES: usize = 20 * 1024 * 1024;
/// The long side of a photo as it is kept. Enough for a slow zoom in a 1080p export.
const PHOTO_PX: u32 = 2560;

type Found = Arc<Vec<FootageClip>>;

#[derive(Clone)]
pub struct Footage {
    http: Client,
    mode: DeploymentMode,
    libraries: Vec<Library>,
    /// How the archives know who asks.
    agent: String,
    kept: Arc<Mutex<HashMap<String, (Instant, Found)>>>,
}

#[derive(Clone)]
struct Library {
    source: FootageSource,
    /// The open archives have none.
    key: Option<SecretString>,
    base_url: String,
}

impl Library {
    fn secret(&self) -> &str {
        self.key.as_ref().map_or("", |key| key.expose_secret())
    }
}

impl Footage {
    pub fn from_config(config: &AppConfig) -> Result<Self> {
        let library = |source: FootageSource, key: Option<SecretString>, real: &str| Library {
            source,
            key,
            base_url: match &config.footage_base_url {
                Some(stand_in) => format!("{}/{}", stand_in.trim_end_matches('/'), source.as_str()),
                None => real.to_string(),
            },
        };
        let stock = [
            (
                FootageSource::Pexels,
                &config.pexels_api_key,
                "https://api.pexels.com",
            ),
            (
                FootageSource::Pixabay,
                &config.pixabay_api_key,
                "https://pixabay.com",
            ),
        ];
        let mut libraries: Vec<Library> = stock
            .into_iter()
            .filter(|(_, key, _)| key.is_some())
            .map(|(source, key, real)| library(source, key.clone(), real))
            .collect();
        libraries.push(library(
            FootageSource::Commons,
            None,
            "https://commons.wikimedia.org",
        ));
        libraries.push(library(
            FootageSource::Nasa,
            None,
            "https://images-api.nasa.gov",
        ));
        let mode = config.provider_network();
        Ok(Self {
            http: build_http_client(mode, Duration::from_secs(120))?,
            mode,
            libraries,
            agent: match &config.footage_contact {
                Some(contact) => format!("Motivebox/1.0 ({contact})"),
                None => "Motivebox/1.0".to_string(),
            },
            kept: Arc::default(),
        })
    }

    /// Whether the stock libraries know their keys.
    pub async fn check_keys(&self) -> Result<()> {
        for library in self.libraries.iter().filter(|l| l.key.is_some()) {
            let ask = Ask::Search {
                words: "sea",
                wide: true,
                page: 1,
            };
            match self.ask(library, true, ask).await {
                Err(err) if !err.is_retryable() => {
                    return Err(MotiveboxError::Validation(format!(
                        "{} does not accept this key",
                        match library.source {
                            FootageSource::Pixabay => "Pixabay",
                            _ => "Pexels",
                        }
                    )));
                }
                answer => answer?,
            };
        }
        Ok(())
    }

    pub fn sources(&self) -> Vec<FootageSource> {
        self.libraries.iter().map(|l| l.source).collect()
    }

    /// Asks every library at once, for clips or for photos. One that fails is left out unless all of
    /// them do.
    pub async fn search(
        &self,
        query: &str,
        photos: bool,
        wide: bool,
        page: u32,
    ) -> Result<Vec<FootageClip>> {
        let query: String = query.trim().chars().take(MAX_QUERY_CHARS).collect();
        let asked: Vec<&Library> = self
            .libraries
            .iter()
            .filter(|l| {
                l.source != FootageSource::Nasa || (photos && archives::is_about_space(&query))
            })
            .collect();
        let answers = join_all(asked.iter().map(|library| {
            let ask = Ask::Search {
                words: &query,
                wide,
                page,
            };
            self.ask(library, photos, ask)
        }))
        .await;
        // What was filmed as stock comes first, the archives fill in.
        let (mut stock, mut open) = (Vec::new(), Vec::new());
        let mut problem = None;
        for (library, answer) in asked.iter().zip(answers) {
            match answer {
                Ok(found) if library.key.is_some() => stock.push(found.as_ref().clone()),
                Ok(found) => open.push(found.as_ref().clone()),
                Err(err) => {
                    warn!(error = %err, "a footage library did not answer");
                    problem = Some(err);
                }
            }
        }
        match problem {
            Some(err) if stock.is_empty() && open.is_empty() => Err(err),
            _ => Ok([interleave(stock), interleave(open)].concat()),
        }
    }

    /// Looks a clip up again by its id, so that a download address never comes from a browser.
    pub async fn clip(
        &self,
        source: FootageSource,
        source_id: &str,
        photo: bool,
    ) -> Result<FootageClip> {
        let gone = || {
            let what = if photo { "photo" } else { "clip" };
            MotiveboxError::Validation(format!("this {what} is no longer available"))
        };
        let known = match source {
            FootageSource::Nasa => archives::is_nasa_id(source_id),
            _ => {
                (1..=20).contains(&source_id.len()) && source_id.bytes().all(|b| b.is_ascii_digit())
            }
        };
        if !known {
            return Err(gone());
        }
        let library = self
            .libraries
            .iter()
            .find(|l| l.source == source)
            .ok_or_else(gone)?;
        let found = self.ask(library, photo, Ask::One(source_id)).await?;
        found.first().cloned().ok_or_else(gone)
    }

    async fn ask(&self, library: &Library, photos: bool, ask: Ask<'_>) -> Result<Found> {
        let key = format!("{}:{photos}:{ask:?}", library.source.as_str());
        if let Some((at, found)) = self.kept().get(&key)
            && at.elapsed() < KEEP_FOR
        {
            return Ok(found.clone());
        }
        let found = Arc::new(match library.source {
            FootageSource::Pexels => self.ask_pexels(library, photos, ask).await?,
            FootageSource::Pixabay => self.ask_pixabay(library, photos, ask).await?,
            FootageSource::Commons => self.ask_commons(library, photos, ask).await?,
            FootageSource::Nasa => self.ask_nasa(library, ask).await?,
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

    async fn ask_pexels(
        &self,
        library: &Library,
        photos: bool,
        ask: Ask<'_>,
    ) -> Result<Vec<FootageClip>> {
        let request = |path: &str| {
            self.http
                .get(format!("{}/v1/{path}", library.base_url))
                .header(header::AUTHORIZATION, library.secret())
        };
        match ask {
            Ask::One(id) if photos => {
                let photo: Option<PexelsPhoto> =
                    fetch("pexels", request(&format!("photos/{id}"))).await?;
                Ok(photo.map(FootageClip::from).into_iter().collect())
            }
            Ask::One(id) => {
                let video: Option<PexelsVideo> =
                    fetch("pexels", request(&format!("videos/videos/{id}"))).await?;
                Ok(video.map(FootageClip::from).into_iter().collect())
            }
            Ask::Search { words, wide, page } => {
                let path = if photos { "search" } else { "videos/search" };
                let orientation = if wide { "landscape" } else { "portrait" };
                let answer: Option<PexelsPage> = fetch(
                    "pexels",
                    request(path).query(&[
                        ("query", words),
                        ("orientation", orientation),
                        ("per_page", &PER_PAGE.to_string()),
                        ("page", &page.to_string()),
                    ]),
                )
                .await?;
                let PexelsPage { videos, photos } = answer.unwrap_or_default();
                Ok(videos
                    .into_iter()
                    .map(FootageClip::from)
                    .chain(photos.into_iter().map(FootageClip::from))
                    .collect())
            }
        }
    }

    async fn ask_pixabay(
        &self,
        library: &Library,
        photos: bool,
        ask: Ask<'_>,
    ) -> Result<Vec<FootageClip>> {
        let mut params = vec![
            ("key", library.secret().to_string()),
            ("safesearch", "true".to_string()),
        ];
        // Drawings are what Motivebox makes by itself.
        let (path, kind) = if photos {
            ("api/", ("image_type", "photo"))
        } else {
            ("api/videos/", ("video_type", "film"))
        };
        match ask {
            Ask::One(id) => params.push(("id", id.to_string())),
            Ask::Search { words, wide, page } => {
                params.extend([
                    ("q", words.to_string()),
                    (kind.0, kind.1.to_string()),
                    ("per_page", PER_PAGE.to_string()),
                    ("page", page.to_string()),
                ]);
                if photos {
                    let orientation = if wide { "horizontal" } else { "vertical" };
                    params.push(("orientation", orientation.to_string()));
                }
            }
        }
        let request = self
            .http
            .get(format!("{}/{path}", library.base_url))
            .query(&params);
        if photos {
            let answer: Option<PixabayPage<PixabayPhoto>> = fetch("pixabay", request).await?;
            let hits = answer.map(|a| a.hits).unwrap_or_default();
            return Ok(hits.into_iter().map(FootageClip::from).collect());
        }
        let answer: Option<PixabayPage<PixabayVideo>> = fetch("pixabay", request).await?;
        let hits = answer.map(|a| a.hits).unwrap_or_default();
        Ok(hits.into_iter().map(FootageClip::from).collect())
    }

    /// Downloads the lightest sharp file, or a smaller one when that is too heavy.
    pub async fn download(&self, clip: &FootageClip) -> Result<Vec<u8>> {
        let mut lost = None;
        for file in clip.files_to_try() {
            match self.fetch_file(clip, file).await {
                Ok(Some(bytes)) => return Ok(bytes),
                Ok(None) => {}
                Err(err) => lost = Some(err),
            }
        }
        if let Some(err) = lost {
            return Err(err);
        }
        Err(MotiveboxError::Validation(
            if clip.still {
                "this photo is too heavy, choose another one"
            } else {
                "this clip is too heavy, choose a shorter one"
            }
            .to_string(),
        ))
    }

    /// None when the file is too heavy.
    async fn fetch_file(&self, clip: &FootageClip, file: &FootageFile) -> Result<Option<Vec<u8>>> {
        let name = clip.source.as_str();
        let most = if clip.still {
            MAX_PHOTO_BYTES
        } else {
            MAX_CLIP_BYTES
        };
        let lost = |err: reqwest::Error| MotiveboxError::provider_transient(name, describe(err));
        let mut url = validate_external_base_url(&file.url, self.mode)?;
        // The shared client follows no redirects, so that each new address can be checked first.
        for _ in 0..4 {
            let mut request = self.http.get(url.clone());
            if clip.source == FootageSource::Commons {
                request = request.header(header::USER_AGENT, &self.agent);
            }
            let mut resp = request.send().await.map_err(lost)?;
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
            if resp.content_length().is_some_and(|n| n > most as u64) {
                return Ok(None);
            }
            let mut bytes = Vec::new();
            while let Some(chunk) = resp.chunk().await.map_err(lost)? {
                if bytes.len() + chunk.len() > most {
                    return Ok(None);
                }
                bytes.extend_from_slice(&chunk);
            }
            let expected = if clip.still {
                photo_type(&bytes).is_some()
            } else {
                bytes.get(4..8) == Some(b"ftyp") || is_webm(&bytes)
            };
            if !expected {
                return Err(MotiveboxError::provider_permanent(
                    name,
                    "the file is not what the library said",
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

/// The MIME type and file extension of a photo, from its first bytes.
pub fn photo_type(bytes: &[u8]) -> Option<(&'static str, &'static str)> {
    match imagesize::image_type(bytes).ok()? {
        imagesize::ImageType::Jpeg => Some(("image/jpeg", "jpg")),
        imagesize::ImageType::Png => Some(("image/png", "png")),
        imagesize::ImageType::Webp => Some(("image/webp", "webp")),
        _ => None,
    }
}

/// Wikimedia Commons keeps its clips as WebM, which has to be converted before an export.
pub fn is_webm(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3])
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
    Search {
        words: &'a str,
        /// Whether the frame of the episode is wide.
        wide: bool,
        page: u32,
    },
    /// The find with this id.
    One(&'a str),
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

#[derive(Default, Deserialize)]
struct PexelsPage {
    #[serde(default)]
    videos: Vec<PexelsVideo>,
    #[serde(default)]
    photos: Vec<PexelsPhoto>,
}

#[derive(Deserialize)]
struct PexelsPhoto {
    id: u64,
    width: u32,
    height: u32,
    url: String,
    photographer: String,
    photographer_url: String,
    #[serde(default)]
    alt: Option<String>,
    src: PexelsSizes,
}

#[derive(Deserialize)]
struct PexelsSizes {
    original: String,
    large2x: String,
    medium: String,
}

/// The size of a photo once it fits in a box, never larger than it was.
fn fit(width: u32, height: u32, box_width: u32, box_height: u32) -> (u32, u32) {
    let scale = (f64::from(box_width) / f64::from(width.max(1)))
        .min(f64::from(box_height) / f64::from(height.max(1)))
        .min(1.0);
    let side = |px: u32| (f64::from(px) * scale).round() as u32;
    (side(width), side(height))
}

impl From<PexelsPhoto> for FootageClip {
    fn from(photo: PexelsPhoto) -> Self {
        let sized = |url: String, (width, height): (u32, u32)| FootageFile { url, width, height };
        // The original can be 50 MB. Its address takes the sizes that Pexels uses in its own links.
        let kept = format!(
            "{}?auto=compress&cs=tinysrgb&h={PHOTO_PX}&w={PHOTO_PX}",
            photo.src.original
        );
        let title = photo.alt.unwrap_or_default().trim().to_string();
        Self {
            source: FootageSource::Pexels,
            source_id: photo.id.to_string(),
            title: if title.is_empty() {
                title_from_page(&photo.url)
            } else {
                title
            },
            page_url: photo.url,
            author: photo.photographer,
            author_url: photo.photographer_url,
            licence: FootageSource::Pexels.stock_licence(),
            width: photo.width,
            height: photo.height,
            duration_ms: 0,
            still: true,
            poster_url: photo.src.medium.clone(),
            preview_url: photo.src.medium,
            files: vec![
                sized(kept, fit(photo.width, photo.height, PHOTO_PX, PHOTO_PX)),
                sized(
                    photo.src.large2x,
                    fit(photo.width, photo.height, 1880, 1300),
                ),
            ],
        }
    }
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
            licence: FootageSource::Pexels.stock_licence(),
            width: video.width,
            height: video.height,
            duration_ms: video.duration.saturating_mul(1000),
            still: false,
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
struct PixabayPage<T> {
    hits: Vec<T>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PixabayPhoto {
    id: u64,
    #[serde(rename = "pageURL")]
    page_url: String,
    tags: String,
    #[serde(rename = "webformatURL")]
    small_url: String,
    /// At most 1280 pixels. Larger files need an approval from Pixabay.
    #[serde(rename = "largeImageURL")]
    large_url: String,
    image_width: u32,
    image_height: u32,
    #[serde(rename = "user_id")]
    user_id: u64,
    user: String,
}

impl From<PixabayPhoto> for FootageClip {
    fn from(photo: PixabayPhoto) -> Self {
        let (width, height) = fit(photo.image_width, photo.image_height, 1280, 1280);
        Self {
            source: FootageSource::Pixabay,
            source_id: photo.id.to_string(),
            title: capitalized(&photo.tags),
            page_url: photo.page_url,
            author_url: format!("https://pixabay.com/users/{}/", photo.user_id),
            author: photo.user,
            licence: FootageSource::Pixabay.stock_licence(),
            width,
            height,
            duration_ms: 0,
            still: true,
            poster_url: photo.small_url.clone(),
            preview_url: photo.small_url,
            files: vec![FootageFile {
                url: photo.large_url,
                width,
                height,
            }],
        }
    }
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
            licence: FootageSource::Pixabay.stock_licence(),
            width,
            height,
            duration_ms: video.duration.saturating_mul(1000),
            still: false,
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
    fn reads_photos_and_keeps_a_size_that_stays_sharp() {
        let photo: PexelsPhoto = serde_json::from_value(json!({
            "id": 2014422, "width": 4000, "height": 6000,
            "url": "https://www.pexels.com/photo/brown-rocks-during-golden-hour-2014422/",
            "photographer": "Joey Farina", "photographer_url": "https://www.pexels.com/@joey",
            "photographer_id": 680589, "avg_color": "#978E82", "alt": "",
            "src": {
                "original": "https://images.pexels.com/photos/2014422/a.jpeg",
                "large2x": "https://images.pexels.com/photos/2014422/a.jpeg?dpr=2",
                "medium": "https://images.pexels.com/photos/2014422/a.jpeg?h=350"
            }
        }))
        .unwrap();
        let photo = FootageClip::from(photo);
        assert!(photo.still);
        assert_eq!(photo.title, "Brown rocks during golden hour");
        let files = photo.files_to_try();
        assert_eq!((files[0].width, files[0].height), (1707, 2560));
        assert!(files[0].url.ends_with("&h=2560&w=2560"));

        let photo: PixabayPhoto = serde_json::from_value(json!({
            "id": 195893, "pageURL": "https://pixabay.com/en/blossom-195893/", "type": "photo",
            "tags": "blossom, bloom", "previewURL": "https://cdn.pixabay.com/p_150.jpg",
            "webformatURL": "https://pixabay.com/get/w_640.jpg",
            "largeImageURL": "https://pixabay.com/get/l_1280.jpg",
            "imageWidth": 4000, "imageHeight": 2250, "user_id": 48777, "user": "Josch13"
        }))
        .unwrap();
        let photo = FootageClip::from(photo);
        assert_eq!((photo.width, photo.height), (1280, 720));
        assert_eq!(photo.files_to_try().len(), 1);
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
