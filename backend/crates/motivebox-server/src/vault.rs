//! Encrypts provider keys and authenticator secrets at rest.

use aes_gcm::aead::{Aead, AeadCore, KeyInit, OsRng, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use motivebox_core::error::{MotiveboxError, Result};
use secrecy::{ExposeSecret, SecretString};

const NONCE_LEN: usize = 12;

#[derive(Clone)]
pub struct Vault {
    cipher: Aes256Gcm,
}

pub struct Sealed {
    pub nonce: Vec<u8>,
    pub ciphertext: Vec<u8>,
}

impl Vault {
    /// `key` is 32 random bytes in base64, as `openssl rand -base64 32` prints them.
    pub fn new(key: &SecretString) -> Result<Self> {
        let bytes = STANDARD
            .decode(key.expose_secret().trim())
            .ok()
            .filter(|bytes| bytes.len() == 32)
            .ok_or_else(|| {
                MotiveboxError::Validation(
                    "VAULT_KEY must be 32 bytes in base64 (openssl rand -base64 32)".to_string(),
                )
            })?;
        let cipher = Aes256Gcm::new_from_slice(&bytes)
            .map_err(|_| MotiveboxError::Internal("invalid vault key".to_string()))?;
        Ok(Self { cipher })
    }

    /// `context` names the row the secret belongs to. A ciphertext copied to another row does not
    /// decrypt.
    pub fn seal(&self, plaintext: &[u8], context: &str) -> Result<Sealed> {
        let nonce = Aes256Gcm::generate_nonce(&mut OsRng);
        let payload = Payload {
            msg: plaintext,
            aad: context.as_bytes(),
        };
        let ciphertext = self
            .cipher
            .encrypt(&nonce, payload)
            .map_err(|_| MotiveboxError::Internal("encryption failed".to_string()))?;
        Ok(Sealed {
            nonce: nonce.to_vec(),
            ciphertext,
        })
    }

    pub fn open(&self, sealed: &Sealed, context: &str) -> Result<Vec<u8>> {
        if sealed.nonce.len() != NONCE_LEN {
            return Err(MotiveboxError::Internal(
                "stored secret is damaged".to_string(),
            ));
        }
        let payload = Payload {
            msg: &sealed.ciphertext,
            aad: context.as_bytes(),
        };
        self.cipher
            .decrypt(Nonce::from_slice(&sealed.nonce), payload)
            .map_err(|_| {
                MotiveboxError::Internal(
                    "a stored secret cannot be decrypted; check VAULT_KEY".to_string(),
                )
            })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vault(byte: u8) -> Vault {
        Vault::new(&SecretString::from(STANDARD.encode([byte; 32]))).expect("vault")
    }

    #[test]
    fn a_secret_opens_only_with_its_key_and_its_row() {
        let sealed = vault(1)
            .seal(b"sk-or-secret", "org-a/openrouter")
            .expect("seal");
        assert!(!sealed.ciphertext.windows(5).any(|w| w == b"sk-or"));
        assert_eq!(
            vault(1).open(&sealed, "org-a/openrouter").expect("open"),
            b"sk-or-secret"
        );
        assert!(vault(1).open(&sealed, "org-b/openrouter").is_err());
        assert!(vault(2).open(&sealed, "org-a/openrouter").is_err());
    }

    #[test]
    fn short_keys_are_refused() {
        assert!(Vault::new(&SecretString::from("c2hvcnQ=")).is_err());
    }
}
