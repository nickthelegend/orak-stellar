//! Spike: a Stellar smart account that pays only when one Orak signed twice,
//! with ed25519 and with Falcon-512 (the Round-3 scheme, not FIPS 206, which
//! NIST hasn't published).
//!
//! Stellar has no native Falcon function, so the check runs in this contract.
//! Copyright (c) 2026 Nivesh Gajengi. MIT licence. Testnet only, not audited.
#![no_std]
use falcon_512_core::{FalconVerifier, FALCON_512_PUBKEY_SIZE, FALCON_512_SIG_PADDED_SIZE};
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractimpl, contracttype,
    crypto::Hash,
    Bytes, BytesN, Env, Vec,
};

/// Both signatures cover `DOMAIN || payload`, so neither counts anywhere else.
pub const DOMAIN: &[u8; 26] = b"orak-stellar/falcon-512/v1";
const MSG: usize = 26 + 32;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    FalconSignatureMissing = 1,
    FalconSignatureWrong = 2,
    BadKey = 3,
}

#[contracttype]
#[derive(Clone)]
pub struct Keys {
    pub ed: BytesN<32>,
    pub falcon: BytesN<897>,
}

#[contracttype]
#[derive(Clone)]
pub struct Proof {
    pub ed: BytesN<64>,
    pub falcon: Option<BytesN<666>>,
}

#[contracttype]
enum Key {
    Keys,
}

#[contract]
pub struct OrakFalcon;

#[contractimpl]
impl OrakFalcon {
    pub fn __constructor(env: Env, keys: Keys) -> Result<(), Error> {
        if keys.falcon.get_unchecked(0) != 9 {
            return Err(Error::BadKey);
        }
        env.storage().instance().set(&Key::Keys, &keys);
        Ok(())
    }

    pub fn keys(env: Env) -> Keys {
        env.storage().instance().get(&Key::Keys).unwrap()
    }
}

#[contractimpl]
impl CustomAccountInterface for OrakFalcon {
    type Signature = Proof;
    type Error = Error;

    #[allow(non_snake_case)]
    fn __check_auth(env: Env, payload: Hash<32>, proof: Proof, _contexts: Vec<Context>) -> Result<(), Error> {
        let Some(falcon) = proof.falcon else { return Err(Error::FalconSignatureMissing) };
        let keys = Self::keys(env.clone());
        let mut msg = [0u8; MSG];
        msg[..26].copy_from_slice(DOMAIN);
        msg[26..].copy_from_slice(&payload.to_array());

        // Traps, and the payment fails, unless the signature is right.
        env.crypto().ed25519_verify(&keys.ed, &Bytes::from_slice(&env, &msg), &proof.ed);

        let pk: [u8; FALCON_512_PUBKEY_SIZE] = keys.falcon.to_array();
        let sig: [u8; FALCON_512_SIG_PADDED_SIZE] = falcon.to_array();
        if !FalconVerifier::verify_512(&pk, &msg, &sig) {
            return Err(Error::FalconSignatureWrong);
        }
        Ok(())
    }
}

#[cfg(test)]
mod test;
