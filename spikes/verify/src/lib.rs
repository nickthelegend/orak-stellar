//! Orak Stellar day-1 gate contract: thin wrappers over Soroban's native
//! ML-DSA host functions (CAP-87), so the tests can call them through a real
//! contract invocation, natively and as Wasm.
#![no_std]
use soroban_sdk::{contract, contractimpl, Bytes, BytesN, Env};

#[contract]
pub struct MlDsaGate;

#[contractimpl]
impl MlDsaGate {
    /// Panics (traps) unless `sig` is a valid pure FIPS 204 ML-DSA-65 signature.
    pub fn verify65(env: Env, pk: BytesN<1952>, msg: Bytes, sig: BytesN<3309>, ctx: Bytes) {
        env.crypto().ml_dsa_65_verify(&pk, &msg, &sig, &ctx);
    }

    /// Panics (traps) unless `sig` is a valid pure FIPS 204 ML-DSA-44 signature.
    pub fn verify44(env: Env, pk: BytesN<1312>, msg: Bytes, sig: BytesN<2420>, ctx: Bytes) {
        env.crypto().ml_dsa_44_verify(&pk, &msg, &sig, &ctx);
    }
}

#[cfg(test)]
mod test;
