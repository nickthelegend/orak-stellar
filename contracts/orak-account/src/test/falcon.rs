//! The `falcon` build: an approval with Falcon-512 instead of ML-DSA-65. The
//! signatures come from the Orak's own signer (firmware/test/falcon_vectors.c).
use super::*;
use crate::falcon::FalconError;

fn vector(what: &str) -> Option<StdVec<u8>> {
    let hex = include_str!("falcon.txt").lines().find_map(|l| l.strip_prefix(what)?.strip_prefix(' '))?;
    Some((0..hex.len()).step_by(2).map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap()).collect())
}

impl Device {
    /// Devices without a vector only register a key: it starts like one and nobody signs with it.
    pub fn falcon_key(&self, env: &Env) -> BytesN<897> {
        let n = self.ed.to_bytes()[0];
        let pk = vector(&std::format!("key {n}")).unwrap_or_else(|| {
            let mut b = std::vec![n; 897];
            b[0] = 9;
            b
        });
        BytesN::from_array(env, pk.as_slice().try_into().unwrap())
    }
    fn falcon_sig(&self, env: &Env, payload: &[u8; 32]) -> Bytes {
        let what = std::format!("sig {} {}", self.ed.to_bytes()[0], payload[0]);
        Bytes::from_slice(env, &vector(&what).unwrap())
    }
    fn approve_falcon(&self, env: &Env, slot: u32, payload: &[u8; 32]) -> OrakSig {
        OrakSig { device: slot, ed: self.ed_sig(env, ORAK_CONTEXT, payload), pq: Some(self.falcon_sig(env, payload)) }
    }
}

fn pay(t: &T, sigs: StdVec<OrakSig>) -> AuthResult {
    check(t, orak(t, sigs), std::vec![transfer_ctx(t, &t.xlm, &t.alice, 900 * XLM)])
}

#[test]
fn one_account_takes_both_kinds_of_approval() {
    let t = setup();
    let d = &t.devices[0];
    assert_eq!(pay(&t, std::vec![d.approve_falcon(&t.env, 0, &PAYLOAD)]), Ok(()));
    assert_eq!(pay(&t, std::vec![d.approve(&t.env, 0, &PAYLOAD)]), Ok(()));
}

#[test]
fn falcon_without_the_right_ed25519_half_is_refused() {
    let t = setup();
    let s = OrakSig { ed: Device::new(99).ed_sig(&t.env, ORAK_CONTEXT, &PAYLOAD), ..t.devices[0].approve_falcon(&t.env, 0, &PAYLOAD) };
    assert_trapped(pay(&t, std::vec![s]), "ed25519 half from the wrong key");
}

#[test]
fn a_wrong_falcon_signature_is_refused() {
    let t = setup();
    let d = &t.devices[0];
    let good = d.approve_falcon(&t.env, 0, &PAYLOAD);
    let with = |pq: Bytes| pay(&t, std::vec![OrakSig { pq: Some(pq), ..good.clone() }]);
    let wrong = |r: AuthResult, what: &str| {
        assert_eq!(r, Err(Err(InvokeError::Contract(FalconError::FalconSignatureWrong as u32))), "{what}")
    };
    wrong(with(Device::new(99).falcon_sig(&t.env, &PAYLOAD)), "somebody else's key");
    wrong(with(d.falcon_sig(&t.env, &[8u8; 32])), "the right key, for another payment");
    for at in [0u32, 1, 40, 41, 300, 665] {
        let mut pq = good.pq.clone().unwrap();
        pq.set(at, pq.get_unchecked(at) ^ 1);
        wrong(with(pq), "one bit changed");
    }
}

#[test]
fn a_signature_of_any_other_length_is_refused() {
    let t = setup();
    let good = t.devices[0].approve_falcon(&t.env, 0, &PAYLOAD);
    for n in [0u32, 64, 665, 667, 3308, 3310] {
        let mut pq = Bytes::new(&t.env);
        for i in 0..n {
            pq.push_back(good.pq.clone().unwrap().get(i).unwrap_or(0));
        }
        let r = pay(&t, std::vec![OrakSig { pq: Some(pq), ..good.clone() }]);
        assert_eq!(r, Err(Err(InvokeError::Contract(FalconError::NoSuchSignature as u32))), "{n} bytes");
    }
}

#[test]
fn a_treasury_takes_one_of_each() {
    let t = setup_n(3, 2);
    let (a, b) = (&t.devices[0], &t.devices[2]);
    assert_eq!(pay(&t, std::vec![a.approve(&t.env, 0, &PAYLOAD), b.approve_falcon(&t.env, 2, &PAYLOAD)]), Ok(()));
    // one Orak that signs both ways is still one Orak
    let twice = std::vec![a.approve(&t.env, 0, &PAYLOAD), a.approve_falcon(&t.env, 0, &PAYLOAD)];
    assert_eq!(pay(&t, twice), err(Error::UnknownDevice));
}

#[test]
fn a_key_that_is_not_falcon_512_is_refused() {
    let t = setup();
    let mut new = Device::new(77).orak(&t.env);
    let used = t.devices[0].orak(&t.env).falcon;
    t.env.mock_all_auths();
    assert_eq!(t.client().try_propose_rotation(&0, &Orak { falcon: used, ..new.clone() }), Err(Ok(Error::BadConfig)));
    new.falcon.set(0, 10);
    assert_eq!(t.client().try_propose_rotation(&0, &new), Err(Ok(Error::BadConfig)));
}
