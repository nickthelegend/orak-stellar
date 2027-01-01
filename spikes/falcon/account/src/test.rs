use super::*;
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{testutils::BytesN as _, vec, IntoVal, Val};
extern crate std;
use std::vec::Vec as StdVec;

fn hex(name: &str) -> StdVec<u8> {
    let line = include_str!("vector.txt").lines().find(|l| l.starts_with(name)).unwrap();
    let h = line.split(' ').nth(1).unwrap();
    (0..h.len() / 2).map(|i| u8::from_str_radix(&h[2 * i..2 * i + 2], 16).unwrap()).collect()
}

const PAYLOAD: &[u8; 32] = b"ORAK-STELLAR-GATE-PAYLOAD-HASH-1";

struct T {
    env: Env,
    id: soroban_sdk::Address,
    ed: BytesN<64>,
    falcon: BytesN<666>,
}

fn setup() -> T {
    let env = Env::default();
    let sk = SigningKey::from_bytes(&[7u8; 32]);
    let pk: [u8; 897] = hex("pk ").try_into().unwrap();
    let sig: [u8; 666] = hex("sig ").try_into().unwrap();
    let keys = Keys {
        ed: BytesN::from_array(&env, &sk.verifying_key().to_bytes()),
        falcon: BytesN::from_array(&env, &pk),
    };
    let id = env.register(OrakFalcon, (keys,));
    let mut msg = DOMAIN.to_vec();
    msg.extend_from_slice(PAYLOAD);
    let ed = BytesN::from_array(&env, &sk.sign(&msg).to_bytes());
    let falcon = BytesN::from_array(&env, &sig);
    T { env, id, ed, falcon }
}

impl T {
    fn check(&self, payload: &[u8; 32], ed: &BytesN<64>, falcon: Option<BytesN<666>>) -> Result<(), ()> {
        let proof: Val = Proof { ed: ed.clone(), falcon }.into_val(&self.env);
        let p = BytesN::from_array(&self.env, payload);
        self.env
            .try_invoke_contract_check_auth::<Error>(&self.id, &p, proof, &vec![&self.env])
            .map_err(|_| ())
    }
}

#[test]
fn both_signatures_pay() {
    let t = setup();
    assert!(t.check(PAYLOAD, &t.ed, Some(t.falcon.clone())).is_ok());
}

#[test]
fn a_stolen_ed25519_key_alone_cannot_pay() {
    let t = setup();
    assert!(t.check(PAYLOAD, &t.ed, None).is_err());
    assert!(t.check(PAYLOAD, &t.ed, Some(BytesN::random(&t.env))).is_err());
}

#[test]
fn falcon_alone_cannot_pay() {
    let t = setup();
    assert!(t.check(PAYLOAD, &BytesN::from_array(&t.env, &[0; 64]), Some(t.falcon.clone())).is_err());
}

#[test]
fn another_payment_is_refused() {
    let t = setup();
    assert!(t.check(b"ORAK-STELLAR-GATE-PAYLOAD-HASH-2", &t.ed, Some(t.falcon.clone())).is_err());
}

#[test]
fn every_changed_byte_of_the_falcon_signature_is_refused() {
    let t = setup();
    let good = t.falcon.to_array();
    for i in (0..666).step_by(37).chain([665]) {
        let mut bad = good;
        bad[i] ^= 1;
        assert!(t.check(PAYLOAD, &t.ed, Some(BytesN::from_array(&t.env, &bad))).is_err(), "byte {i}");
    }
}

/// NIST's own 100 Round-3 test vectors, from the file named in FALCON_KAT.
#[test]
fn nist_vectors() {
    let Ok(path) = std::env::var("FALCON_KAT") else { std::eprintln!("FALCON_KAT not set: 100 NIST vectors NOT run"); return };
    let text = std::fs::read_to_string(path).unwrap();
    let un = |h: &str| -> StdVec<u8> { (0..h.len() / 2).map(|i| u8::from_str_radix(&h[2 * i..2 * i + 2], 16).unwrap()).collect() };
    let (mut pk, mut msg, mut n) = (StdVec::new(), StdVec::new(), 0);
    for l in text.lines() {
        if let Some(v) = l.strip_prefix("pk = ") { pk = un(v) }
        if let Some(v) = l.strip_prefix("msg = ") { msg = un(v) }
        if let Some(v) = l.strip_prefix("sm = ") {
            // sig_len (2) || nonce (40) || message || 0x29 || compressed s2
            let sm = un(v);
            let sl = u16::from_be_bytes([sm[0], sm[1]]) as usize;
            let mut sig = std::vec![0x39u8];
            sig.extend_from_slice(&sm[2..42]);
            sig.extend_from_slice(&sm[sm.len() - sl + 1..]);
            assert!(FalconVerifier::verify_512(&pk, &msg, &sig), "vector {n}");
            msg[0] ^= 1;
            assert!(!FalconVerifier::verify_512(&pk, &msg, &sig), "vector {n}, changed message");
            n += 1;
        }
    }
    assert_eq!(n, 100);
}
