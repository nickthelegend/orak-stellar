//! Falcon-512 beside ML-DSA-65 (the `falcon` feature).
//!
//! Each Orak has both keys, from the same backup words, and every approval
//! carries one of the two signatures: 666 bytes of Falcon-512, or 3,309 of
//! ML-DSA-65. Its length says which. So whoever can forge EITHER of the two, and
//! has the ed25519 key, can pay: that is the price of the choice.
//!
//! Stellar has no native Falcon function, so this contract checks it itself,
//! with Soundness Labs' `falcon-512-core`. It is the Round-3 scheme: NIST hasn't
//! published FIPS 206, and keys may have to change with it.
//! Copyright (c) 2026 Nivesh Gajengi. MIT License. Not audited.
use falcon_512_core::FalconVerifier;
use soroban_sdk::{contracterror, contracttype, panic_with_error, Bytes, BytesN, Env};

/// A Falcon signature covers `FALCON_CONTEXT || payload`.
pub const FALCON_CONTEXT: &[u8; 26] = b"orak-stellar/falcon-512/v1";

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum FalconError {
    /// The Falcon-512 signature isn't this Orak's for this payload.
    FalconSignatureWrong = 30,
    /// The post-quantum half has neither signature's length.
    NoSuchSignature = 31,
}

/// One Orak: its ed25519, ML-DSA-65 and Falcon-512 public keys, all derived on
/// the device from the same backup words.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Orak {
    pub ed: BytesN<32>,
    pub falcon: BytesN<897>,
    pub pq: BytesN<1952>,
}

/// One Orak approval. `pq` is the ML-DSA-65 or the Falcon-512 signature.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrakSig {
    pub device: u32,
    pub ed: BytesN<64>,
    pub pq: Option<Bytes>,
}

/// A Falcon-512 public key starts with its size, log2(512).
pub fn is_key(o: &Orak) -> bool {
    o.falcon.get_unchecked(0) == 9
}

/// Traps (and the auth fails) unless one of the two signatures verifies.
pub fn verify_either(env: &Env, o: &Orak, payload: &Bytes, sig: &Bytes, ctx: &Bytes) {
    if let Ok(s) = BytesN::<3309>::try_from(sig) {
        env.crypto().ml_dsa_65_verify(&o.pq, payload, &s, ctx);
    } else if let Ok(s) = BytesN::<666>::try_from(sig) {
        let mut msg = [0u8; 26 + 32];
        msg[..26].copy_from_slice(FALCON_CONTEXT);
        payload.copy_into_slice(&mut msg[26..]);
        if !FalconVerifier::verify_512(&o.falcon.to_array(), &msg, &s.to_array()) {
            panic_with_error!(env, FalconError::FalconSignatureWrong);
        }
    } else {
        panic_with_error!(env, FalconError::NoSuchSignature);
    }
}
