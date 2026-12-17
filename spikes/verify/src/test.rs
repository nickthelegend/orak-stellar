//! Accept / reject tests for the vectors in spikes/vectors (made by mldsa-native
//! with the ESP32 sketch's own config), plus the CPU cost of one verify.
extern crate std;

use super::{MlDsaGate, MlDsaGateClient};
use soroban_sdk::{
    xdr::{ContractCostType, ScErrorCode, ScErrorType},
    Bytes, BytesN, Env, Error, InvokeError,
};
use std::println;

const WRONG_CTX: &[u8] = b"orak-stellar/v2";

fn flip(bytes: &[u8], byte: usize, bit: u8) -> std::vec::Vec<u8> {
    let mut v = bytes.to_vec();
    v[byte] ^= 1 << bit;
    v
}

/// A rejection must be the host's ML-DSA failure (Crypto, InvalidInput) and
/// nothing else. The caller of a failed contract call only sees
/// (Context, InvalidAction), so this checks both: the error a calling contract
/// gets from try_*, and the host error inside the panic the plain call raises.
/// (Crypto, InvalidInput) is what the host's ML-DSA path returns both for
/// "failed verification" and for a "malformed signature" that does not decode
/// (a flipped bit in the hint bytes), and nothing else in this call path does.
fn assert_crypto_reject<T: core::fmt::Debug, C: core::fmt::Debug>(
    r: Result<Result<T, C>, Result<Error, InvokeError>>,
    plain_call: impl FnOnce(),
    what: &str,
) {
    let caller_sees = Error::from_type_and_code(ScErrorType::Context, ScErrorCode::InvalidAction);
    match r {
        Err(Ok(e)) => assert_eq!(e, caller_sees, "{what}: rejected, but with an unexpected error"),
        other => panic!("{what}: expected a rejection, got {other:?}"),
    }
    let p = std::panic::catch_unwind(std::panic::AssertUnwindSafe(plain_call))
        .expect_err(what);
    let msg = p
        .downcast_ref::<std::string::String>()
        .cloned()
        .or_else(|| p.downcast_ref::<&str>().map(|s| std::string::String::from(*s)))
        .unwrap_or_default();
    assert!(
        msg.contains("Error(Crypto, InvalidInput)"),
        "{what}: the host did not fail ML-DSA verification: {msg}"
    );
}

/// The Wasm built by run.sh (cargo build --target wasm32v1-none --release).
fn gate_wasm() -> std::vec::Vec<u8> {
    let path = std::env::var("ORAK_GATE_WASM").unwrap_or_else(|_| {
        std::format!(
            "{}/../target/wasm32v1-none/release/orak_mldsa_gate.wasm",
            env!("CARGO_MANIFEST_DIR")
        )
    });
    std::fs::read(&path).unwrap_or_else(|e| {
        panic!("Setup required: build the gate Wasm first (spikes/verify/run.sh). Cannot read {path}: {e}")
    })
}

macro_rules! level {
    ($m:ident, $dir:literal, $pkn:literal, $sign:literal, $verify:ident, $try_verify:ident,
     $params:ty, $c_vk:ident, $c_sig:ident, $c_ver:ident) => {
        mod $m {
            use super::*;
            use ml_dsa::Keypair;

            const PK: &[u8; $pkn] = include_bytes!(concat!("../../vectors/", $dir, "/pk.bin"));
            const PK_WRONG: &[u8; $pkn] =
                include_bytes!(concat!("../../vectors/", $dir, "/pk_wrong.bin"));
            const MSG: &[u8] = include_bytes!(concat!("../../vectors/", $dir, "/msg.bin"));
            const CTX: &[u8] = include_bytes!(concat!("../../vectors/", $dir, "/ctx.bin"));
            const SIG_EMPTY: &[u8; $sign] =
                include_bytes!(concat!("../../vectors/", $dir, "/sig_empty.bin"));
            const SIG_CTX: &[u8; $sign] =
                include_bytes!(concat!("../../vectors/", $dir, "/sig_ctx.bin"));
            const SIG_DET: &[u8; $sign] =
                include_bytes!(concat!("../../vectors/", $dir, "/sig_det_empty.bin"));

            fn pk(env: &Env, b: &[u8; $pkn]) -> BytesN<$pkn> {
                BytesN::from_array(env, b)
            }
            fn sig(env: &Env, b: &[u8]) -> BytesN<$sign> {
                BytesN::from_array(env, b.try_into().unwrap())
            }
            fn b(env: &Env, s: &[u8]) -> Bytes {
                Bytes::from_slice(env, s)
            }

            #[test]
            fn accepts_hedged_signature_empty_context() {
                let env = Env::default();
                let c = MlDsaGateClient::new(&env, &env.register(MlDsaGate, ()));
                c.$verify(&pk(&env, PK), &b(&env, MSG), &sig(&env, SIG_EMPTY), &b(&env, &[]));
            }

            #[test]
            fn accepts_hedged_signature_with_context() {
                let env = Env::default();
                let c = MlDsaGateClient::new(&env, &env.register(MlDsaGate, ()));
                c.$verify(&pk(&env, PK), &b(&env, MSG), &sig(&env, SIG_CTX), &b(&env, CTX));
            }

            #[test]
            fn accepts_deterministic_signature() {
                let env = Env::default();
                let c = MlDsaGateClient::new(&env, &env.register(MlDsaGate, ()));
                c.$verify(&pk(&env, PK), &b(&env, MSG), &sig(&env, SIG_DET), &b(&env, &[]));
            }

            #[test]
            fn rejects_a_flipped_signature_bit() {
                let env = Env::default();
                let c = MlDsaGateClient::new(&env, &env.register(MlDsaGate, ()));
                // c~ at the start, z in the middle, the hint at the end.
                for (byte, bit) in [(0usize, 0u8), ($sign / 2, 3), ($sign - 1, 7)] {
                    let bad = flip(SIG_EMPTY, byte, bit);
                    let (p, m, s, x) = (pk(&env, PK), b(&env, MSG), sig(&env, &bad), b(&env, &[]));
                    let r = c.$try_verify(&p, &m, &s, &x);
                    assert_crypto_reject(r, || c.$verify(&p, &m, &s, &x),
                        &std::format!("flipped bit {bit} of byte {byte}"));
                }
            }

            #[test]
            fn rejects_a_flipped_message_bit() {
                let env = Env::default();
                let c = MlDsaGateClient::new(&env, &env.register(MlDsaGate, ()));
                let bad = flip(MSG, 31, 0);
                let (p, m, s, x) = (pk(&env, PK), b(&env, &bad), sig(&env, SIG_EMPTY), b(&env, &[]));
                let r = c.$try_verify(&p, &m, &s, &x);
                assert_crypto_reject(r, || c.$verify(&p, &m, &s, &x), "changed message");
            }

            #[test]
            fn rejects_the_wrong_context() {
                let env = Env::default();
                let c = MlDsaGateClient::new(&env, &env.register(MlDsaGate, ()));
                let cases: [(&[u8], &[u8], &str); 3] = [
                    (SIG_CTX, &[], "context signature checked with empty context"),
                    (SIG_EMPTY, CTX, "empty-context signature checked with a context"),
                    (SIG_CTX, WRONG_CTX, "context signature checked with another context"),
                ];
                for (sg, ctx, what) in cases {
                    let (p, m, s, x) = (pk(&env, PK), b(&env, MSG), sig(&env, sg), b(&env, ctx));
                    let r = c.$try_verify(&p, &m, &s, &x);
                    assert_crypto_reject(r, || c.$verify(&p, &m, &s, &x), what);
                }
            }

            #[test]
            fn rejects_the_wrong_key() {
                let env = Env::default();
                let c = MlDsaGateClient::new(&env, &env.register(MlDsaGate, ()));
                for (sg, ctx) in [(SIG_EMPTY, &[][..]), (SIG_CTX, CTX)] {
                    let (p, m, s, x) = (pk(&env, PK_WRONG), b(&env, MSG), sig(&env, sg), b(&env, ctx));
                    let r = c.$try_verify(&p, &m, &s, &x);
                    assert_crypto_reject(r, || c.$verify(&p, &m, &s, &x), "wrong public key");
                }
            }

            /// FIPS 204 KeyGen_internal from xi = 00..1f in RustCrypto ml-dsa (the
            /// crate the Soroban host verifies with) gives the same public key as
            /// mldsa-native. This is what lets backup words restore the same key.
            #[test]
            fn keygen_from_seed_matches_rustcrypto() {
                let mut xi = [0u8; 32];
                for (i, x) in xi.iter_mut().enumerate() {
                    *x = i as u8;
                }
                let sk = ml_dsa::SigningKey::<$params>::from_seed(&xi.into());
                let vk = sk.verifying_key().encode();
                assert_eq!(vk.as_slice(), &PK[..], "public keys differ");
            }

            fn report(env: &Env, label: &str) {
                let budget = env.cost_estimate().budget();
                let total = budget.cpu_instruction_cost();
                let vk = budget.tracker(ContractCostType::$c_vk);
                let sg = budget.tracker(ContractCostType::$c_sig);
                let ve = budget.tracker(ContractCostType::$c_ver);
                println!(
                    "COST {label}: total cpu_insns={total} mem_bytes={} | decode_vk={} decode_sig={} verify={} (verify input bytes={:?})",
                    budget.memory_bytes_cost(), vk.cpu, sg.cpu, ve.cpu, ve.inputs
                );
            }

            #[test]
            fn cost_of_one_verify_native_contract() {
                let env = Env::default();
                let c = MlDsaGateClient::new(&env, &env.register(MlDsaGate, ()));
                let (p, m, s, x) = (pk(&env, PK), b(&env, MSG), sig(&env, SIG_EMPTY), b(&env, &[]));
                env.cost_estimate().budget().reset_unlimited();
                c.$verify(&p, &m, &s, &x);
                report(&env, concat!($dir, " native contract, 32-byte msg"));
            }

            #[test]
            fn cost_of_one_verify_wasm_contract() {
                let env = Env::default();
                let wasm = gate_wasm();
                let id = env.register(wasm.as_slice(), ());
                let c = MlDsaGateClient::new(&env, &id);
                let (p, m, s, x) = (pk(&env, PK), b(&env, MSG), sig(&env, SIG_EMPTY), b(&env, &[]));
                env.cost_estimate().budget().reset_unlimited();
                c.$verify(&p, &m, &s, &x);
                report(&env, concat!($dir, " Wasm contract, 32-byte msg"));
                let pw = pk(&env, PK_WRONG);
                let r = c.$try_verify(&pw, &m, &s, &x);
                assert_crypto_reject(r, || c.$verify(&pw, &m, &s, &x), "wrong public key (Wasm)");
            }
        }
    };
}

level!(ml_dsa_65, "ml-dsa-65", 1952, 3309, verify65, try_verify65, ml_dsa::MlDsa65,
       MlDsa65DecodeVerifyingKey, MlDsa65DecodeSignature, VerifyMlDsa65Sig);
level!(ml_dsa_44, "ml-dsa-44", 1312, 2420, verify44, try_verify44, ml_dsa::MlDsa44,
       MlDsa44DecodeVerifyingKey, MlDsa44DecodeSignature, VerifyMlDsa44Sig);

/// Signatures made by the ESP32 firmware itself (the spike sketch), read from a
/// directory written by firmware-spike/gate_log.py: pk, msg, ctx, sig_ctx.
fn check_device_dir(dir: &str, level: u32) {
    let rd = |f: &str| {
        std::fs::read(std::format!("{dir}/{f}"))
            .unwrap_or_else(|e| panic!("Setup required: no {dir}/{f} ({e}); run firmware-spike/gate_log.py first"))
    };
    let (pkb, msg, ctx, sigb) = (rd("pk.bin"), rd("msg.bin"), rd("ctx.bin"), rd("sig_ctx.bin"));
    let env = Env::default();
    let c = MlDsaGateClient::new(&env, &env.register(MlDsaGate, ()));
    let (m, x) = (Bytes::from_slice(&env, &msg), Bytes::from_slice(&env, &ctx));
    let bad = flip(&sigb, sigb.len() / 2, 1);
    match level {
        65 => {
            let p = BytesN::<1952>::from_array(&env, pkb.as_slice().try_into().expect("pk size"));
            let s = BytesN::<3309>::from_array(&env, sigb.as_slice().try_into().expect("sig size"));
            c.verify65(&p, &m, &s, &x);
            let sb = BytesN::<3309>::from_array(&env, bad.as_slice().try_into().unwrap());
            let r = c.try_verify65(&p, &m, &sb, &x);
            assert_crypto_reject(r, || c.verify65(&p, &m, &sb, &x), "device signature, flipped bit");
        }
        44 => {
            let p = BytesN::<1312>::from_array(&env, pkb.as_slice().try_into().expect("pk size"));
            let s = BytesN::<2420>::from_array(&env, sigb.as_slice().try_into().expect("sig size"));
            c.verify44(&p, &m, &s, &x);
            let sb = BytesN::<2420>::from_array(&env, bad.as_slice().try_into().unwrap());
            let r = c.try_verify44(&p, &m, &sb, &x);
            assert_crypto_reject(r, || c.verify44(&p, &m, &sb, &x), "device signature, flipped bit");
        }
        _ => panic!("level must be 44 or 65"),
    }
    println!("ACCEPTED ML-DSA-{level} signature from {dir}");
}

/// The ESP32 firmware image, run in Espressif QEMU (firmware-spike/qemu.sh):
/// its hedged signature with context "orak-stellar/v1" is accepted.
#[test]
fn qemu_firmware_signature_accepted_ml_dsa_65() {
    check_device_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../vectors/qemu/ml-dsa-65"), 65);
}

#[test]
fn qemu_firmware_signature_accepted_ml_dsa_44() {
    check_device_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/../vectors/qemu/ml-dsa-44"), 44);
}

/// The real board: firmware-spike/flash.sh writes spikes/vectors/device/ml-dsa-<level>.
/// Ignored until the board has run: `run.sh --ignored device`.
#[test]
#[ignore = "needs the HW-951 board: run firmware-spike/flash.sh first"]
fn device_signature_accepted() {
    let level: u32 = std::env::var("ORAK_DEVICE_LEVEL").ok().and_then(|v| v.parse().ok()).unwrap_or(65);
    let dir = std::env::var("ORAK_DEVICE_VECTORS").unwrap_or_else(|_| {
        std::format!("{}/../vectors/device/ml-dsa-{level}", env!("CARGO_MANIFEST_DIR"))
    });
    check_device_dir(&dir, level);
}
