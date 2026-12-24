use std::io;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::Arc;
use std::time::Duration;

use chrono::Utc;
use hmac::{Hmac, Mac};
use motivebox_core::error::{MotiveboxError, Result};
use reqwest::Client;
use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use reqwest::redirect::Policy;
use secrecy::{ExposeSecret, SecretString};
use sha2::Sha256;
use url::Url;
use uuid::Uuid;

use crate::config::DeploymentMode;

type HmacSha256 = Hmac<Sha256>;

/// Signs and verifies short-lived tenant-scoped media URLs and renderer webhook payloads.
#[derive(Clone)]
pub struct HmacSigner {
    secret: SecretString,
}

impl HmacSigner {
    pub fn new(secret: SecretString) -> Self {
        Self { secret }
    }

    pub fn sign_bytes(&self, payload: &[u8]) -> String {
        let mut mac = HmacSha256::new_from_slice(self.secret.expose_secret().as_bytes())
            .expect("HMAC-SHA256 accepts keys of any size");
        mac.update(payload);
        hex::encode(mac.finalize().into_bytes())
    }

    pub fn verify_bytes(&self, payload: &[u8], signature_hex: &str) -> Result<()> {
        let provided = hex::decode(signature_hex)
            .map_err(|_| MotiveboxError::Unauthorized("malformed signature".to_string()))?;
        let mut mac = HmacSha256::new_from_slice(self.secret.expose_secret().as_bytes())
            .expect("HMAC-SHA256 accepts keys of any size");
        mac.update(payload);
        mac.verify_slice(&provided)
            .map_err(|_| MotiveboxError::Unauthorized("invalid signature".to_string()))
    }

    /// Formats `X-Motivebox-Signature: sha256=<hex>` per PHASE_0_SPEC.md Section 5.
    pub fn sign_webhook_header(&self, payload: &[u8]) -> String {
        format!("sha256={}", self.sign_bytes(payload))
    }

    /// Verifies `X-Motivebox-Signature: sha256=<hex>` using constant-time comparison.
    pub fn verify_webhook_header(&self, payload: &[u8], header_value: &str) -> Result<()> {
        let hex_sig = header_value.strip_prefix("sha256=").ok_or_else(|| {
            MotiveboxError::Unauthorized("signature must start with 'sha256='".to_string())
        })?;
        self.verify_bytes(payload, hex_sig)
    }

    /// Signs a tenant-scoped media action (`GET` or `PUT`) on an asset ID until `expires_at_unix`.
    pub fn sign_media_token(
        &self,
        method: &str,
        organization_id: Uuid,
        asset_id: Uuid,
        expires_at_unix: i64,
    ) -> String {
        let message = format!("{method}:{organization_id}:{asset_id}:{expires_at_unix}");
        self.sign_bytes(message.as_bytes())
    }

    pub fn verify_media_token(
        &self,
        method: &str,
        organization_id: Uuid,
        asset_id: Uuid,
        expires_at_unix: i64,
        signature_hex: &str,
    ) -> Result<()> {
        if Utc::now().timestamp() > expires_at_unix {
            return Err(MotiveboxError::Unauthorized(
                "signed media URL has expired".to_string(),
            ));
        }
        let message = format!("{method}:{organization_id}:{asset_id}:{expires_at_unix}");
        self.verify_bytes(message.as_bytes(), signature_hex)
    }
}

/// DNS resolver for Cloud Mode that rejects any resolved private, loopback, or metadata IP
/// to defeat DNS-rebinding and hostname-based SSRF bypasses.
struct CloudSsrfDnsResolver;

impl Resolve for CloudSsrfDnsResolver {
    fn resolve(&self, name: Name) -> Resolving {
        let host = name.as_str().to_string();
        Box::pin(async move {
            let addrs: Vec<SocketAddr> =
                tokio::net::lookup_host((host.as_str(), 0)).await?.collect();
            for addr in &addrs {
                if is_blocked_cloud_ip(addr.ip()) {
                    return Err(Box::new(io::Error::new(
                        io::ErrorKind::PermissionDenied,
                        format!("blocked SSRF IP '{}' resolved for host '{host}'", addr.ip()),
                    ))
                        as Box<dyn std::error::Error + Send + Sync>);
                }
            }
            Ok(Box::new(addrs.into_iter()) as Addrs)
        })
    }
}

/// Builds a hardened outbound HTTP client with explicit connect/request timeouts,
/// redirect blocking (`Policy::none()`), and DNS-pinning SSRF protection in Cloud Mode.
pub fn build_http_client(mode: DeploymentMode, request_timeout: Duration) -> Result<Client> {
    let mut builder = Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(request_timeout)
        .redirect(Policy::none());

    if !mode.is_local() {
        builder = builder.dns_resolver(Arc::new(CloudSsrfDnsResolver));
    }

    builder
        .build()
        .map_err(|err| MotiveboxError::Internal(format!("failed to build HTTP client: {err}")))
}

/// Compares secrets without revealing by its timing where they differ.
pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0, |diff, (x, y)| diff | (x ^ y)) == 0
}

/// Validates user-supplied or custom OpenAI-compatible base URLs against SSRF.
pub fn validate_external_base_url(raw_url: &str, mode: DeploymentMode) -> Result<Url> {
    let parsed = Url::parse(raw_url).map_err(|err| {
        MotiveboxError::Validation(format!("invalid base URL '{raw_url}': {err}"))
    })?;

    match parsed.scheme() {
        "https" => {}
        "http" if mode.is_local() => {}
        "http" => {
            return Err(MotiveboxError::Validation(
                "custom provider endpoints must use HTTPS in cloud mode".to_string(),
            ));
        }
        other => {
            return Err(MotiveboxError::Validation(format!(
                "unsupported URL scheme '{other}'"
            )));
        }
    }

    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(MotiveboxError::Validation(
            "embedded credentials in provider base URL are forbidden".to_string(),
        ));
    }

    let host = parsed
        .host_str()
        .ok_or_else(|| MotiveboxError::Validation("provider base URL missing host".to_string()))?;

    if mode.is_local() {
        return Ok(parsed);
    }

    let host_lower = host.to_ascii_lowercase();
    if host_lower == "localhost"
        || host_lower.ends_with(".localhost")
        || host_lower.ends_with(".internal")
        || host_lower.ends_with(".local")
        || host_lower == "metadata.google.internal"
    {
        return Err(MotiveboxError::Validation(format!(
            "blocked internal host '{host}' in cloud mode"
        )));
    }

    if let Ok(ip) = host.trim_matches(['[', ']']).parse::<IpAddr>()
        && is_blocked_cloud_ip(ip)
    {
        return Err(MotiveboxError::Validation(format!(
            "blocked private/non-routable IP '{ip}' in cloud mode"
        )));
    }

    Ok(parsed)
}

pub fn is_blocked_cloud_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_blocked_v4(v4),
        IpAddr::V6(v6) => is_blocked_v6(v6),
    }
}

fn is_blocked_v4(ip: Ipv4Addr) -> bool {
    let octets = ip.octets();
    octets[0] == 0 // 0.0.0.0/8 "this network"
        || ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local() // covers 169.254.169.254 metadata
        || ip.is_broadcast()
        || ip.is_unspecified()
        || ip.is_multicast()
        || (octets[0] == 100 && (64..=127).contains(&octets[1])) // CGNAT 100.64.0.0/10
}

fn is_blocked_v6(ip: Ipv6Addr) -> bool {
    if let Some(mapped_v4) = ip.to_ipv4_mapped() {
        return is_blocked_v4(mapped_v4);
    }
    let segments = ip.segments();
    ip.is_loopback()
        || ip.is_unspecified()
        || ip.is_multicast()
        || (segments[0] & 0xfe00) == 0xfc00 // Unique local fc00::/7
        || (segments[0] & 0xffc0) == 0xfe80 // Link-local fe80::/10
}

/// Validates provider resource IDs (like ElevenLabs `voice_id`) before URL path interpolation.
pub fn validate_safe_path_segment(label: &str, value: &str) -> Result<()> {
    let valid = !value.is_empty()
        && value.len() <= 128
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    if !valid {
        return Err(MotiveboxError::Validation(format!(
            "invalid {label} '{value}': must match ^[A-Za-z0-9_-]{{1,128}}$"
        )));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hmac_media_token_binds_organization_method_and_expiry() {
        let signer = HmacSigner::new(SecretString::from("super-secret-signing-key-32-chars!!"));
        let org_a = Uuid::now_v7();
        let org_b = Uuid::now_v7();
        let asset_id = Uuid::now_v7();
        let exp = Utc::now().timestamp() + 300;
        let sig = signer.sign_media_token("GET", org_a, asset_id, exp);

        signer
            .verify_media_token("GET", org_a, asset_id, exp, &sig)
            .expect("valid signature");

        // Swapping organization_id fails
        assert!(
            signer
                .verify_media_token("GET", org_b, asset_id, exp, &sig)
                .is_err()
        );
        // Wrong HTTP method fails
        assert!(
            signer
                .verify_media_token("PUT", org_a, asset_id, exp, &sig)
                .is_err()
        );
        // Expired token fails
        assert!(
            signer
                .verify_media_token("GET", org_a, asset_id, Utc::now().timestamp() - 5, &sig)
                .is_err()
        );
    }

    #[test]
    fn webhook_header_enforces_sha256_prefix() {
        let signer = HmacSigner::new(SecretString::from("renderer-secret-key-32-chars-min!!"));
        let body = br#"{"job_id":"123","status":"succeeded"}"#;
        let hdr = signer.sign_webhook_header(body);
        assert!(hdr.starts_with("sha256="));
        signer
            .verify_webhook_header(body, &hdr)
            .expect("valid header");
        // Raw hex without prefix is rejected
        let raw_hex = hdr.strip_prefix("sha256=").unwrap();
        assert!(signer.verify_webhook_header(body, raw_hex).is_err());
    }

    #[test]
    fn ssrf_guard_blocks_private_zero_net_and_metadata_targets_in_cloud_mode() {
        for blocked in [
            "http://api.openai.com/v1",
            "https://0.0.0.1/v1",
            "https://127.0.0.1:11434/v1",
            "https://169.254.169.254/latest/meta-data",
            "https://10.0.0.5/v1",
            "https://192.168.1.10/v1",
            "https://localhost/v1",
            "https://[::1]/v1",
            "https://[fd00::1]/v1",
            "https://user:pass@api.example.com/v1",
        ] {
            assert!(
                validate_external_base_url(blocked, DeploymentMode::Cloud).is_err(),
                "expected cloud mode to block {blocked}"
            );
        }

        assert!(
            validate_external_base_url("https://openrouter.ai/api/v1", DeploymentMode::Cloud)
                .is_ok()
        );
        assert!(
            validate_external_base_url("http://127.0.0.1:11434/v1", DeploymentMode::Local).is_ok()
        );
    }

    #[test]
    fn safe_path_segment_rejects_traversal() {
        assert!(validate_safe_path_segment("voice_id", "21m00Tcm4TlvDq8ikWAM").is_ok());
        assert!(validate_safe_path_segment("voice_id", "../admin").is_err());
        assert!(validate_safe_path_segment("voice_id", "abc/def?x=1").is_err());
    }
}
