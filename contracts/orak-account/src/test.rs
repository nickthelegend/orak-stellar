//! Orak account tests. Signatures are real: ed25519 (ed25519-dalek), ML-DSA-65
//! (RustCrypto ml-dsa 0.1.3, the crate Soroban's host verifies with, keys from
//! FIPS 204 KeyGen_internal(xi)) and WebAuthn P-256 (p256). Nothing is mocked:
//! every case goes through the account's real `__check_auth`, either directly
//! with `try_invoke_contract_check_auth` or through a token transfer with
//! signed `SorobanAuthorizationEntry`s, so the host's nonce check runs too.
extern crate std;

#[cfg(feature = "falcon")]
mod falcon;
mod friends;

use super::*;
use ed25519_dalek::{Signer, SigningKey as EdKey};
use ml_dsa::{Keypair, MlDsa65};
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature as P256Sig, SigningKey as P256Key};
use sha2::{Digest, Sha256};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec,
    xdr::{
        self, HashIdPreimage, HashIdPreimageSorobanAuthorization, InvokeContractArgs, Limits, ScAddress, ScVal,
        SorobanAddressCredentials, SorobanAuthorizationEntry, SorobanAuthorizedFunction,
        SorobanAuthorizedInvocation, SorobanCredentials, WriteXdr,
    },
    IntoVal, InvokeError, Val,
};
use std::vec::Vec as StdVec;

const XLM: i128 = 10_000_000; // stroops

// ------------------------------------------------------------------ signers

struct Device {
    ed: EdKey,
    pq: ml_dsa::SigningKey<MlDsa65>,
}

impl Device {
    fn new(n: u8) -> Self {
        let ed = EdKey::from_bytes(&[n; 32]);
        let xi: [u8; 32] = core::array::from_fn(|i| (i as u8).wrapping_mul(7).wrapping_add(n));
        let pq = ml_dsa::SigningKey::<MlDsa65>::from_seed(&xi.into());
        Device { ed, pq }
    }
    fn orak(&self, env: &Env) -> Orak {
        let pk = self.pq.verifying_key().encode();
        Orak {
            ed: BytesN::from_array(env, &self.ed.verifying_key().to_bytes()),
            #[cfg(feature = "falcon")]
            falcon: self.falcon_key(env),
            pq: BytesN::from_array(env, pk.as_slice().try_into().unwrap()),
        }
    }
    fn ed_sig(&self, env: &Env, domain: &[u8], payload: &[u8; 32]) -> BytesN<64> {
        let mut m = domain.to_vec();
        m.extend_from_slice(payload);
        BytesN::from_array(env, &self.ed.sign(&m).to_bytes())
    }
    fn pq_sig(&self, env: &Env, payload: &[u8; 32], ctx: &[u8]) -> BytesN<3309> {
        let s = self.pq.expanded_key().sign_deterministic(payload, ctx).unwrap().encode();
        BytesN::from_array(env, s.as_slice().try_into().unwrap())
    }
    /// What an Orak returns after the hold: both halves over the same payload.
    fn approve(&self, env: &Env, slot: u32, payload: &[u8; 32]) -> OrakSig {
        OrakSig {
            device: slot,
            ed: self.ed_sig(env, ORAK_CONTEXT, payload),
            pq: Some(self.pq_sig(env, payload, ORAK_CONTEXT).into()),
        }
    }
}

struct Passkey(P256Key);

impl Passkey {
    fn new() -> Self {
        Passkey(P256Key::from_slice(&[0x42; 32]).unwrap())
    }
    fn public(&self, env: &Env) -> BytesN<65> {
        let p = self.0.verifying_key().to_encoded_point(false);
        BytesN::from_array(env, p.as_bytes().try_into().unwrap())
    }
    /// A WebAuthn assertion as a browser makes it: the payload is the challenge.
    fn assert(&self, env: &Env, payload: &[u8; 32]) -> WebAuthnProof {
        let mut ad = Sha256::digest(b"orak.local").to_vec();
        ad.push(0x05); // UP | UV
        ad.extend_from_slice(&[0, 0, 0, 1]);
        let ch = webauthn::base64url_32(payload);
        let cdj = std::format!(
            "{{\"type\":\"webauthn.get\",\"challenge\":\"{}\",\"origin\":\"https://orak.local\",\"crossOrigin\":false}}",
            core::str::from_utf8(&ch).unwrap()
        );
        let mut msg = ad.clone();
        msg.extend_from_slice(&Sha256::digest(cdj.as_bytes()));
        let digest = Sha256::digest(&msg);
        let sig: P256Sig = self.0.sign_prehash(&digest).unwrap();
        let sig = sig.normalize_s().unwrap_or(sig);
        WebAuthnProof {
            authenticator_data: Bytes::from_slice(env, &ad),
            client_data_json: Bytes::from_slice(env, cdj.as_bytes()),
            signature: BytesN::from_array(env, &sig.to_bytes().into()),
        }
    }
}

// ------------------------------------------------------------------ fixture

struct T {
    env: Env,
    account: Address,
    xlm: Address,
    usdc: Address,
    devices: StdVec<Device>,
    passkey: Passkey,
    agent: EdKey,
    alice: Address,
    merchant: Address,
}

impl T {
    fn client(&self) -> OrakAccountClient<'_> {
        OrakAccountClient::new(&self.env, &self.account)
    }
    fn tok(&self, t: &Address) -> TokenClient<'_> {
        TokenClient::new(&self.env, t)
    }
}

fn setup_n(n: usize, threshold: u32) -> T {
    let env = Env::default();
    env.ledger().set_timestamp(1_797_500_000);
    let admin = Address::generate(&env);
    let xlm = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let usdc = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let devices: StdVec<Device> = (0..n).map(|i| Device::new(10 + i as u8)).collect();
    let passkey = Passkey::new();
    let mut oraks = Vec::new(&env);
    for d in &devices {
        oraks.push_back(d.orak(&env));
    }
    let account = env.register(
        OrakAccount,
        (oraks, threshold, Some(passkey.public(&env)), xlm.clone(), 50 * XLM, 3_600u64),
    );
    env.mock_all_auths();
    StellarAssetClient::new(&env, &xlm).mint(&account, &(1_000 * XLM));
    StellarAssetClient::new(&env, &usdc).mint(&account, &(1_000 * XLM));
    let agent = EdKey::from_bytes(&[0xA6; 32]);
    let alice = Address::generate(&env);
    let merchant = Address::generate(&env);
    let t = T { env, account, xlm, usdc, devices, passkey, agent, alice, merchant };
    // The agent may pay the merchant only, in XLM, 5 per payment, 12 per day.
    t.client().set_agent(&Some(AgentPolicy {
        key: BytesN::from_array(&t.env, &t.agent.verifying_key().to_bytes()),
        token: t.xlm.clone(),
        recipients: vec![&t.env, t.merchant.clone()],
        per_payment: 5 * XLM,
        per_day: 12 * XLM,
    }));
    // From here on every auth is real.
    t.env.set_auths(&[]);
    t
}

fn setup() -> T {
    setup_n(1, 1)
}

fn transfer_ctx(t: &T, token: &Address, to: &Address, amount: i128) -> Context {
    Context::Contract(ContractContext {
        contract: token.clone(),
        fn_name: Symbol::new(&t.env, "transfer"),
        args: (t.account.clone(), to.clone(), amount).into_val(&t.env),
    })
}

fn self_ctx(t: &T, name: &str, args: Vec<Val>) -> Context {
    Context::Contract(ContractContext {
        contract: t.account.clone(),
        fn_name: Symbol::new(&t.env, name),
        args,
    })
}

const PAYLOAD: [u8; 32] = [7u8; 32];

type AuthResult = Result<(), Result<Error, InvokeError>>;

fn check(t: &T, proof: Proof, ctxs: StdVec<Context>) -> AuthResult {
    let mut v = Vec::new(&t.env);
    for c in ctxs {
        v.push_back(c);
    }
    t.env.try_invoke_contract_check_auth::<Error>(
        &t.account,
        &BytesN::from_array(&t.env, &PAYLOAD),
        proof.into_val(&t.env),
        &v,
    )
}

fn orak(t: &T, sigs: StdVec<OrakSig>) -> Proof {
    let mut v = Vec::new(&t.env);
    for s in sigs {
        v.push_back(s);
    }
    Proof::Orak(v)
}

fn agent_proof(t: &T, payload: &[u8; 32]) -> Proof {
    let mut m = AGENT_CONTEXT.to_vec();
    m.extend_from_slice(payload);
    Proof::Agent(BytesN::from_array(&t.env, &t.agent.sign(&m).to_bytes()))
}

fn err(e: Error) -> AuthResult {
    Err(Ok(e))
}

/// A failed host crypto check traps inside __check_auth: the caller sees an
/// abort, never a success.
fn assert_trapped(r: AuthResult, what: &str) {
    match r {
        Err(Err(_)) => {}
        other => panic!("{what}: expected the host to reject the signature, got {other:?}"),
    }
}

// ------------------------------------------------------------------ the hybrid rule

#[test]
fn orak_hybrid_approval_is_accepted() {
    let t = setup();
    let s = t.devices[0].approve(&t.env, 0, &PAYLOAD);
    let r = check(&t, orak(&t, std::vec![s]), std::vec![transfer_ctx(&t, &t.xlm, &t.alice, 900 * XLM)]);
    assert_eq!(r, Ok(()));
}

#[test]
fn ed25519_alone_is_refused_missing_pq() {
    // The hacked-laptop case: the attacker has the ed25519 key, not the Orak.
    let t = setup();
    let d = &t.devices[0];
    let s = OrakSig { device: 0, ed: d.ed_sig(&t.env, ORAK_CONTEXT, &PAYLOAD), pq: None };
    let r = check(&t, orak(&t, std::vec![s]), std::vec![transfer_ctx(&t, &t.xlm, &t.alice, XLM)]);
    assert_eq!(r, err(Error::PqSignatureMissing));
}

#[test]
fn stolen_ed25519_with_a_forged_pq_signature_is_refused() {
    let t = setup();
    let d = &t.devices[0];
    let attacker = Device::new(99);
    let s = OrakSig {
        device: 0,
        ed: d.ed_sig(&t.env, ORAK_CONTEXT, &PAYLOAD),
        pq: Some(attacker.pq_sig(&t.env, &PAYLOAD, ORAK_CONTEXT).into()),
    };
    assert_trapped(
        check(&t, orak(&t, std::vec![s]), std::vec![transfer_ctx(&t, &t.xlm, &t.alice, XLM)]),
        "pq half from the wrong key",
    );
}

#[test]
fn wrong_ed25519_key_is_refused() {
    let t = setup();
    let attacker = Device::new(99);
    let s = OrakSig {
        device: 0,
        ed: attacker.ed_sig(&t.env, ORAK_CONTEXT, &PAYLOAD),
        pq: Some(t.devices[0].pq_sig(&t.env, &PAYLOAD, ORAK_CONTEXT).into()),
    };
    assert_trapped(
        check(&t, orak(&t, std::vec![s]), std::vec![transfer_ctx(&t, &t.xlm, &t.alice, XLM)]),
        "ed half from the wrong key",
    );
}

#[test]
fn wrong_context_is_refused() {
    let t = setup();
    let d = &t.devices[0];
    // ML-DSA signed under another context string.
    let s = OrakSig {
        device: 0,
        ed: d.ed_sig(&t.env, ORAK_CONTEXT, &PAYLOAD),
        pq: Some(d.pq_sig(&t.env, &PAYLOAD, b"orak-stellar/v2").into()),
    };
    assert_trapped(check(&t, orak(&t, std::vec![s]), std::vec![]), "pq context v2");
    // ML-DSA with no context at all.
    let s = OrakSig {
        device: 0,
        ed: d.ed_sig(&t.env, ORAK_CONTEXT, &PAYLOAD),
        pq: Some(d.pq_sig(&t.env, &PAYLOAD, b"").into()),
    };
    assert_trapped(check(&t, orak(&t, std::vec![s]), std::vec![]), "pq empty context");
    // ed25519 over the bare payload (what a plain Stellar signer would sign).
    let s = OrakSig {
        device: 0,
        ed: d.ed_sig(&t.env, b"", &PAYLOAD),
        pq: Some(d.pq_sig(&t.env, &PAYLOAD, ORAK_CONTEXT).into()),
    };
    assert_trapped(check(&t, orak(&t, std::vec![s]), std::vec![]), "ed without the domain");
    // An agent-domain ed25519 signature can't stand in for the Orak's half.
    let s = OrakSig {
        device: 0,
        ed: d.ed_sig(&t.env, AGENT_CONTEXT, &PAYLOAD),
        pq: Some(d.pq_sig(&t.env, &PAYLOAD, ORAK_CONTEXT).into()),
    };
    assert_trapped(check(&t, orak(&t, std::vec![s]), std::vec![]), "ed under the agent domain");
}

#[test]
fn signatures_for_another_payload_are_refused() {
    let t = setup();
    let s = t.devices[0].approve(&t.env, 0, &[8u8; 32]);
    assert_trapped(check(&t, orak(&t, std::vec![s]), std::vec![]), "other payload");
}

#[test]
fn unknown_slot_and_empty_proof_are_refused() {
    let t = setup();
    let s = t.devices[0].approve(&t.env, 1, &PAYLOAD);
    assert_eq!(check(&t, orak(&t, std::vec![s]), std::vec![]), err(Error::UnknownDevice));
    assert_eq!(check(&t, orak(&t, std::vec![]), std::vec![]), err(Error::BelowThreshold));
}

// ------------------------------------------------------------------ end to end, with the host's nonce

fn sc_address(env: &Env, a: &Address) -> ScAddress {
    match ScVal::try_from_val(env, &a.to_val()).unwrap() {
        ScVal::Address(x) => x,
        _ => unreachable!(),
    }
}

/// The invocation a token transfer from the account makes, as the account authorizes it.
fn transfer_invocation(t: &T, token: &Address, to: &Address, amount: i128) -> SorobanAuthorizedInvocation {
    let args: StdVec<ScVal> = std::vec![
        ScVal::Address(sc_address(&t.env, &t.account)),
        ScVal::Address(sc_address(&t.env, to)),
        sv(&t.env, amount),
    ];
    SorobanAuthorizedInvocation {
        function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
            contract_address: sc_address(&t.env, token),
            function_name: "transfer".try_into().unwrap(),
            args: args.try_into().unwrap(),
        }),
        sub_invocations: Default::default(),
    }
}

/// sha256(HashIdPreimage::SorobanAuthorization): exactly what the Orak hashes on its screen.
fn payload_for(t: &T, nonce: i64, exp: u32, inv: &SorobanAuthorizedInvocation) -> [u8; 32] {
    let pre = HashIdPreimage::SorobanAuthorization(HashIdPreimageSorobanAuthorization {
        network_id: xdr::Hash(t.env.ledger().network_id().to_array()),
        nonce,
        signature_expiration_ledger: exp,
        invocation: inv.clone(),
    });
    Sha256::digest(pre.to_xdr(Limits::none()).unwrap()).into()
}

fn entry(t: &T, nonce: i64, inv: SorobanAuthorizedInvocation, proof: Proof) -> SorobanAuthorizationEntry {
    SorobanAuthorizationEntry {
        credentials: SorobanCredentials::Address(SorobanAddressCredentials {
            address: sc_address(&t.env, &t.account),
            nonce,
            signature_expiration_ledger: t.env.ledger().sequence() + 100,
            signature: sv(&t.env, proof),
        }),
        root_invocation: inv,
    }
}

fn signed_transfer(
    t: &T,
    nonce: i64,
    to: &Address,
    amount: i128,
    sign: impl Fn(&[u8; 32]) -> Proof,
) -> SorobanAuthorizationEntry {
    let inv = transfer_invocation(t, &t.xlm, to, amount);
    let p = payload_for(t, nonce, t.env.ledger().sequence() + 100, &inv);
    entry(t, nonce, inv, sign(&p))
}

#[test]
fn end_to_end_orak_transfer_moves_funds() {
    let t = setup();
    let e = signed_transfer(&t, 1, &t.alice, 250 * XLM, |p| {
        orak(&t, std::vec![t.devices[0].approve(&t.env, 0, p)])
    });
    t.env.set_auths(&[e]);
    t.tok(&t.xlm).transfer(&t.account, &t.alice, &(250 * XLM));
    assert_eq!(t.tok(&t.xlm).balance(&t.alice), 250 * XLM);
}

#[test]
fn replayed_authorization_is_refused() {
    let t = setup();
    let e = signed_transfer(&t, 7, &t.alice, 10 * XLM, |p| {
        orak(&t, std::vec![t.devices[0].approve(&t.env, 0, p)])
    });
    t.env.set_auths(&[e.clone()]);
    t.tok(&t.xlm).transfer(&t.account, &t.alice, &(10 * XLM));
    // The same signed entry again: the host has consumed nonce 7.
    t.env.set_auths(&[e]);
    let r = t.tok(&t.xlm).try_transfer(&t.account, &t.alice, &(10 * XLM));
    assert!(r.is_err(), "a replayed auth entry must fail");
    assert_eq!(t.tok(&t.xlm).balance(&t.alice), 10 * XLM);
}

#[test]
fn signature_for_one_amount_does_not_authorize_another() {
    let t = setup();
    // The laptop shows 10 XLM to the device but submits 900: the payload differs.
    let inv_shown = transfer_invocation(&t, &t.xlm, &t.alice, 10 * XLM);
    let p = payload_for(&t, 3, t.env.ledger().sequence() + 100, &inv_shown);
    let proof = orak(&t, std::vec![t.devices[0].approve(&t.env, 0, &p)]);
    let inv_sent = transfer_invocation(&t, &t.xlm, &t.alice, 900 * XLM);
    t.env.set_auths(&[entry(&t, 3, inv_sent, proof)]);
    assert!(t.tok(&t.xlm).try_transfer(&t.account, &t.alice, &(900 * XLM)).is_err());
    assert_eq!(t.tok(&t.xlm).balance(&t.alice), 0);
}

// ------------------------------------------------------------------ daily limit (passkey)

#[test]
fn passkey_pays_small_amounts_within_the_daily_limit() {
    let t = setup();
    for (i, amt) in [20 * XLM, 30 * XLM].into_iter().enumerate() {
        let e = signed_transfer(&t, 100 + i as i64, &t.alice, amt, |p| {
            Proof::Passkey(t.passkey.assert(&t.env, p))
        });
        t.env.set_auths(&[e]);
        t.tok(&t.xlm).transfer(&t.account, &t.alice, &amt);
    }
    assert_eq!(t.tok(&t.xlm).balance(&t.alice), 50 * XLM);
    assert_eq!(t.client().spent_today().passkey, 50 * XLM);
}

#[test]
fn passkey_over_the_daily_limit_needs_an_orak() {
    let t = setup();
    let p = Proof::Passkey(t.passkey.assert(&t.env, &PAYLOAD));
    let r = check(&t, p.clone(), std::vec![transfer_ctx(&t, &t.xlm, &t.alice, 51 * XLM)]);
    assert_eq!(r, err(Error::OverDailyLimit));
    // Split across two transfers in one tx: still over.
    let r = check(
        &t,
        p,
        std::vec![transfer_ctx(&t, &t.xlm, &t.alice, 30 * XLM), transfer_ctx(&t, &t.xlm, &t.alice, 21 * XLM)],
    );
    assert_eq!(r, err(Error::OverDailyLimit));
    // The same amount with the Orak goes through.
    let s = t.devices[0].approve(&t.env, 0, &PAYLOAD);
    assert_eq!(check(&t, orak(&t, std::vec![s]), std::vec![transfer_ctx(&t, &t.xlm, &t.alice, 51 * XLM)]), Ok(()));
}

#[test]
fn passkey_limit_is_cumulative_and_resets_the_next_day() {
    let t = setup();
    let e = signed_transfer(&t, 1, &t.alice, 45 * XLM, |p| Proof::Passkey(t.passkey.assert(&t.env, p)));
    t.env.set_auths(&[e]);
    t.tok(&t.xlm).transfer(&t.account, &t.alice, &(45 * XLM));
    let p = Proof::Passkey(t.passkey.assert(&t.env, &PAYLOAD));
    assert_eq!(check(&t, p.clone(), std::vec![transfer_ctx(&t, &t.xlm, &t.alice, 6 * XLM)]), err(Error::OverDailyLimit));
    t.env.ledger().with_mut(|l| l.timestamp += DAY_SECS);
    assert_eq!(check(&t, p, std::vec![transfer_ctx(&t, &t.xlm, &t.alice, 6 * XLM)]), Ok(()));
}

#[test]
fn passkey_cannot_change_settings_or_move_other_tokens() {
    let t = setup();
    let p = Proof::Passkey(t.passkey.assert(&t.env, &PAYLOAD));
    let agent_off: Option<AgentPolicy> = None;
    for ctx in [
        self_ctx(&t, "set_daily_limit", vec![&t.env, (1_000 * XLM).into_val(&t.env)]),
        self_ctx(&t, "set_agent", vec![&t.env, agent_off.into_val(&t.env)]),
        self_ctx(&t, "cancel_rotation", vec![&t.env]),
        transfer_ctx(&t, &t.usdc, &t.alice, XLM),
        Context::Contract(ContractContext {
            contract: t.xlm.clone(),
            fn_name: Symbol::new(&t.env, "approve"),
            args: (t.account.clone(), t.alice.clone(), XLM, 100u32).into_val(&t.env),
        }),
    ] {
        assert_eq!(check(&t, p.clone(), std::vec![ctx]), err(Error::NeedsOrak));
    }
}

#[test]
fn forged_passkey_assertion_is_refused() {
    let t = setup();
    // Signed for another payload: the challenge doesn't match.
    let p = Proof::Passkey(t.passkey.assert(&t.env, &[9u8; 32]));
    assert_eq!(check(&t, p, std::vec![transfer_ctx(&t, &t.xlm, &t.alice, XLM)]), err(Error::BadWebAuthn));
    // Another P-256 key over the right challenge.
    let other = Passkey(P256Key::from_slice(&[0x43; 32]).unwrap());
    let p = Proof::Passkey(other.assert(&t.env, &PAYLOAD));
    assert_trapped(check(&t, p, std::vec![transfer_ctx(&t, &t.xlm, &t.alice, XLM)]), "other passkey");
}

// ------------------------------------------------------------------ agent allowance

#[test]
fn agent_pays_an_allowlisted_merchant_within_caps() {
    let t = setup();
    let e = signed_transfer(&t, 1, &t.merchant, 4 * XLM, |p| agent_proof(&t, p));
    t.env.set_auths(&[e]);
    t.tok(&t.xlm).transfer(&t.account, &t.merchant, &(4 * XLM));
    assert_eq!(t.tok(&t.xlm).balance(&t.merchant), 4 * XLM);
    assert_eq!(t.client().spent_today().agent, 4 * XLM);
}

#[test]
fn agent_off_the_allowlist_is_refused() {
    let t = setup();
    let r = check(&t, agent_proof(&t, &PAYLOAD), std::vec![transfer_ctx(&t, &t.xlm, &t.alice, XLM)]);
    assert_eq!(r, err(Error::NotAllowlisted));
}

#[test]
fn agent_over_its_caps_is_refused() {
    let t = setup();
    let r = check(&t, agent_proof(&t, &PAYLOAD), std::vec![transfer_ctx(&t, &t.xlm, &t.merchant, 6 * XLM)]);
    assert_eq!(r, err(Error::OverAgentCap));
    // Two 5 XLM payments are fine, a third goes over 12 per day.
    for n in 1..=2 {
        let e = signed_transfer(&t, n, &t.merchant, 5 * XLM, |p| agent_proof(&t, p));
        t.env.set_auths(&[e]);
        t.tok(&t.xlm).transfer(&t.account, &t.merchant, &(5 * XLM));
    }
    let r = check(&t, agent_proof(&t, &PAYLOAD), std::vec![transfer_ctx(&t, &t.xlm, &t.merchant, 3 * XLM)]);
    assert_eq!(r, err(Error::OverAgentCap));
    // The Orak approves what the agent can't.
    let s = t.devices[0].approve(&t.env, 0, &PAYLOAD);
    assert_eq!(check(&t, orak(&t, std::vec![s]), std::vec![transfer_ctx(&t, &t.xlm, &t.merchant, 3 * XLM)]), Ok(()));
}

#[test]
fn agent_cannot_touch_other_tokens_or_settings() {
    let t = setup();
    for ctx in [
        transfer_ctx(&t, &t.usdc, &t.merchant, XLM),
        self_ctx(&t, "set_passkey", vec![&t.env, Option::<BytesN<65>>::None.into_val(&t.env)]),
    ] {
        assert_eq!(check(&t, agent_proof(&t, &PAYLOAD), std::vec![ctx]), err(Error::NeedsOrak));
    }
}

#[test]
fn agent_signature_under_the_orak_domain_is_refused() {
    let t = setup();
    let mut m = ORAK_CONTEXT.to_vec();
    m.extend_from_slice(&PAYLOAD);
    let p = Proof::Agent(BytesN::from_array(&t.env, &t.agent.sign(&m).to_bytes()));
    assert_trapped(check(&t, p, std::vec![transfer_ctx(&t, &t.xlm, &t.merchant, XLM)]), "agent wrong domain");
}

// ------------------------------------------------------------------ 2 of 3 treasury

#[test]
fn treasury_needs_two_of_three_oraks() {
    let t = setup_n(3, 2);
    let ctx = || std::vec![transfer_ctx(&t, &t.xlm, &t.alice, 500 * XLM)];
    let a = t.devices[0].approve(&t.env, 0, &PAYLOAD);
    let b = t.devices[1].approve(&t.env, 1, &PAYLOAD);
    let c = t.devices[2].approve(&t.env, 2, &PAYLOAD);
    assert_eq!(check(&t, orak(&t, std::vec![a.clone()]), ctx()), err(Error::BelowThreshold));
    assert_eq!(check(&t, orak(&t, std::vec![a.clone(), c.clone()]), ctx()), Ok(()));
    assert_eq!(check(&t, orak(&t, std::vec![b.clone(), c.clone()]), ctx()), Ok(()));
    assert_eq!(check(&t, orak(&t, std::vec![a.clone(), b.clone(), c.clone()]), ctx()), Ok(()));
    // The same device twice, or out of order, doesn't count twice.
    assert_eq!(check(&t, orak(&t, std::vec![a.clone(), a.clone()]), ctx()), err(Error::UnknownDevice));
    assert_eq!(check(&t, orak(&t, std::vec![c.clone(), a.clone()]), ctx()), err(Error::UnknownDevice));
    // Device 1's signature presented as device 0's.
    let mut b_as_0 = b.clone();
    b_as_0.device = 0;
    assert_trapped(check(&t, orak(&t, std::vec![b_as_0, c.clone()]), ctx()), "signature in the wrong slot");
    // One co-signer without its PQ half sinks the approval.
    let mut c_ed_only = c;
    c_ed_only.pq = None;
    assert_eq!(check(&t, orak(&t, std::vec![a, c_ed_only]), ctx()), err(Error::PqSignatureMissing));
}

#[test]
fn treasury_end_to_end_with_two_devices() {
    let t = setup_n(3, 2);
    let e = signed_transfer(&t, 1, &t.alice, 300 * XLM, |p| {
        orak(&t, std::vec![t.devices[0].approve(&t.env, 0, p), t.devices[2].approve(&t.env, 2, p)])
    });
    t.env.set_auths(&[e]);
    t.tok(&t.xlm).transfer(&t.account, &t.alice, &(300 * XLM));
    assert_eq!(t.tok(&t.xlm).balance(&t.alice), 300 * XLM);
}

// ------------------------------------------------------------------ recovery under a timelock

fn call_signed(t: &T, nonce: i64, name: &str, args: StdVec<ScVal>, sign: impl Fn(&[u8; 32]) -> Proof) {
    let inv = SorobanAuthorizedInvocation {
        function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
            contract_address: sc_address(&t.env, &t.account),
            function_name: name.try_into().unwrap(),
            args: args.try_into().unwrap(),
        }),
        sub_invocations: Default::default(),
    };
    let p = payload_for(t, nonce, t.env.ledger().sequence() + 100, &inv);
    t.env.set_auths(&[entry(t, nonce, inv, sign(&p))]);
}

fn sv<V: IntoVal<Env, Val>>(env: &Env, v: V) -> ScVal {
    ScVal::try_from_val(env, &v.into_val(env)).unwrap()
}

#[test]
fn passkey_proposes_rotation_orak_cancels_timelock_finishes() {
    let t = setup();
    let fresh = Device::new(55);
    let new = fresh.orak(&t.env);

    // A passkey may propose.
    call_signed(&t, 1, "propose_rotation", std::vec![sv(&t.env, 0u32), sv(&t.env, new.clone())], |p| {
        Proof::Passkey(t.passkey.assert(&t.env, p))
    });
    let r = t.client().propose_rotation(&0, &new);
    assert_eq!(r.eta, t.env.ledger().timestamp() + 3_600);
    // Not before the timelock.
    assert_eq!(t.client().try_finish_rotation(), Err(Ok(Error::TimelockActive)));
    // The passkey can't cancel; the Orak can.
    let p = Proof::Passkey(t.passkey.assert(&t.env, &PAYLOAD));
    assert_eq!(check(&t, p, std::vec![self_ctx(&t, "cancel_rotation", vec![&t.env])]), err(Error::NeedsOrak));
    call_signed(&t, 2, "cancel_rotation", std::vec![], |p| orak(&t, std::vec![t.devices[0].approve(&t.env, 0, p)]));
    t.client().cancel_rotation();
    assert_eq!(t.client().rotation(), None);

    // Propose again, wait out the timelock, finish (anyone may).
    call_signed(&t, 3, "propose_rotation", std::vec![sv(&t.env, 0u32), sv(&t.env, new.clone())], |p| {
        Proof::Passkey(t.passkey.assert(&t.env, p))
    });
    t.client().propose_rotation(&0, &new);
    t.env.ledger().with_mut(|l| l.timestamp += 3_600);
    t.env.set_auths(&[]);
    t.client().finish_rotation();
    assert_eq!(t.client().config().oraks.get(0).unwrap(), new);

    // The new device signs; the old one no longer does.
    let s = fresh.approve(&t.env, 0, &PAYLOAD);
    assert_eq!(check(&t, orak(&t, std::vec![s]), std::vec![transfer_ctx(&t, &t.xlm, &t.alice, XLM)]), Ok(()));
    let s = t.devices[0].approve(&t.env, 0, &PAYLOAD);
    assert_trapped(check(&t, orak(&t, std::vec![s]), std::vec![]), "retired device");
}

#[test]
fn settings_need_an_orak() {
    let t = setup();
    call_signed(&t, 1, "set_daily_limit", std::vec![sv(&t.env, 80 * XLM)], |p| {
        orak(&t, std::vec![t.devices[0].approve(&t.env, 0, p)])
    });
    t.client().set_daily_limit(&(80 * XLM));
    assert_eq!(t.client().config().daily_limit, 80 * XLM);
    // Without any auth entry it fails.
    t.env.set_auths(&[]);
    assert!(t.client().try_set_daily_limit(&(90 * XLM)).is_err());
}

#[test]
fn constructor_rejects_bad_configs() {
    let env = Env::default();
    let xlm = Address::generate(&env);
    let d = Device::new(1);
    let one = vec![&env, d.orak(&env)];
    let none: Option<BytesN<65>> = None;
    for (oraks, th, lim) in [
        (one.clone(), 0u32, XLM),
        (one.clone(), 2u32, XLM),
        (Vec::<Orak>::new(&env), 1u32, XLM),
        (one.clone(), 1u32, -1),
    ] {
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            env.register(OrakAccount, (oraks.clone(), th, none.clone(), xlm.clone(), lim, 60u64))
        }));
        assert!(r.is_err(), "threshold {th} limit {lim} should be refused");
    }
}

#[test]
fn cost_of_one_orak_approval() {
    let t = setup();
    let s = t.devices[0].approve(&t.env, 0, &PAYLOAD);
    t.env.cost_estimate().budget().reset_unlimited();
    let r = check(&t, orak(&t, std::vec![s]), std::vec![transfer_ctx(&t, &t.xlm, &t.alice, XLM)]);
    assert_eq!(r, Ok(()));
    std::println!(
        "COST orak 1-of-1 __check_auth (native contract): cpu_insns={} mem_bytes={}",
        t.env.cost_estimate().budget().cpu_instruction_cost(),
        t.env.cost_estimate().budget().memory_bytes_cost()
    );
}
