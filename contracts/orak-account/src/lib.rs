//! Orak Stellar smart account.
//!
//! A Soroban custom account whose owner key lives on an Orak, a handheld
//! ESP32 signer. Every Orak approval carries TWO signatures over the same
//! Soroban auth payload:
//!
//! * ed25519 over `"orak-stellar/v1" || payload` (the curve Stellar uses), and
//! * ML-DSA-65 (FIPS 204, pure) over `payload` with the context string
//!   `"orak-stellar/v1"`, checked with Protocol 30's `ml_dsa_65_verify`.
//!
//! Stealing (or, one day, breaking) the ed25519 key is not enough: without the
//! post-quantum signature the account refuses with `PqSignatureMissing`, and a
//! forged one fails the host's ML-DSA check.
//!
//! Policies, all enforced here in `__check_auth`:
//! * **Orak hybrid** (`Proof::Orak`): `threshold` distinct Oraks (1 for a
//!   personal account, 2 of 3 for a treasury) may authorize anything.
//! * **Daily limit** (`Proof::Passkey`): a phone passkey (WebAuthn, P-256) may
//!   only `transfer` the limit token, up to `daily_limit` per UTC day. Above the
//!   cap the account demands an Orak.
//! * **Agent allowance** (`Proof::Agent`): an AI agent's ed25519 key may only
//!   `transfer` its token to allowlisted recipients, within a per-payment and a
//!   per-day cap. Anything else needs an Orak hold-to-approve.
//! * **Recovery**: a passkey may *propose* replacing one Orak key; it takes
//!   effect only after `timelock` seconds, and any Orak approval can cancel it
//!   in that window.
//! * **Friends** (`friends.rs`): any one of the people the owner picked can lock
//!   the passkey and the agent; enough of them together can bring the account
//!   back with a new Orak, under the same timelock and the same cancel.
//!
//! Built with the `falcon` feature, each Orak also registers a Falcon-512 key,
//! and an approval may carry a Falcon-512 signature instead of the ML-DSA-65
//! one (`falcon.rs`). The ed25519 half is needed either way.
//!
//! Replays are refused by the host itself: every Soroban auth payload commits
//! to a nonce the host consumes, and to the network id.
#![no_std]

#[cfg(feature = "falcon")]
mod falcon;
mod friends;
mod webauthn;
#[cfg(test)]
mod test;

#[cfg(feature = "falcon")]
pub use falcon::{Orak, OrakSig};
use soroban_sdk::{
    auth::{Context, ContractContext, CustomAccountInterface},
    contract, contracterror, contractevent, contractimpl, contracttype,
    crypto::Hash,
    Address, Bytes, BytesN, Env, Symbol, TryFromVal, Vec,
};

/// The domain/context string every Orak signature is bound to.
pub const ORAK_CONTEXT: &[u8] = b"orak-stellar/v1";
/// The domain string an agent key signs under (so an agent signature can
/// never stand in for an Orak's ed25519 half, or the other way round).
pub const AGENT_CONTEXT: &[u8] = b"orak-agent/v1";

pub const MLDSA65_PK: usize = 1952;
pub const MLDSA65_SIG: usize = 3309;
const MAX_ORAKS: u32 = 3;
const DAY_SECS: u64 = 86_400;
const DAY_LEDGERS: u32 = 17_280;
const KEEP: u32 = 120 * DAY_LEDGERS;
const BUMP: u32 = 60 * DAY_LEDGERS;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    /// An Orak approval came without its ML-DSA-65 half.
    PqSignatureMissing = 1,
    /// Fewer distinct Orak approvals than the account's threshold.
    BelowThreshold = 2,
    /// An approval names a device slot the account doesn't have, or repeats one.
    UnknownDevice = 3,
    /// The passkey or agent path was asked to authorize something only an Orak may.
    NeedsOrak = 4,
    /// The passkey path would go over today's limit.
    OverDailyLimit = 5,
    /// The agent paid someone who isn't on its allowlist.
    NotAllowlisted = 6,
    /// The agent went over its per-payment or per-day cap.
    OverAgentCap = 7,
    /// No passkey is registered.
    NoPasskey = 8,
    /// No agent is registered.
    NoAgent = 9,
    /// The WebAuthn assertion is malformed or doesn't commit to this payload.
    BadWebAuthn = 10,
    /// A transfer the account was asked to authorize isn't well formed.
    BadTransfer = 11,
    /// Bad account configuration (threshold, sizes, limits).
    BadConfig = 12,
    /// No key rotation is pending.
    NoRotation = 13,
    /// The rotation's timelock hasn't passed yet.
    TimelockActive = 14,
    /// A rotation is already pending; cancel it first.
    RotationPending = 15,
    /// This address isn't one of the account's friends.
    NotFriend = 16,
    /// A friend locked the account: the passkey and the agent pay nothing, and a swap that friends didn't start waits.
    Locked = 17,
    /// The account isn't locked.
    NotLocked = 18,
    /// This friend already voted for this new Orak.
    AlreadyVoted = 19,
    /// The vote was given for an earlier list, or for a bring-back that is over.
    OldRound = 20,
    /// 2 to 5 different friends, at least 2 of them agreeing, never the account itself, and a waiting time to go with it.
    BadFriends = 21,
}

/// One Orak: its ed25519 public key and its ML-DSA-65 public key, both derived
/// on the device from the same backup words.
#[cfg(not(feature = "falcon"))]
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Orak {
    pub ed: BytesN<32>,
    pub pq: BytesN<1952>,
}

/// One Orak approval. `pq` is optional in the type only so that an
/// ed25519-only attempt is refused with a readable error instead of a decode
/// failure.
#[cfg(not(feature = "falcon"))]
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OrakSig {
    pub device: u32,
    pub ed: BytesN<64>,
    pub pq: Option<BytesN<3309>>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WebAuthnProof {
    pub authenticator_data: Bytes,
    pub client_data_json: Bytes,
    /// Compact (r || s) P-256 signature, s in the low half.
    pub signature: BytesN<64>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Proof {
    Orak(Vec<OrakSig>),
    Passkey(WebAuthnProof),
    Agent(BytesN<64>),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub oraks: Vec<Orak>,
    pub threshold: u32,
    pub passkey: Option<BytesN<65>>,
    /// The token the passkey path may move (the XLM SAC on testnet).
    pub limit_token: Address,
    /// Per UTC day, in the token's smallest unit (stroops for XLM).
    pub daily_limit: i128,
    /// Seconds between proposing a key rotation and being able to finish it.
    pub timelock: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AgentPolicy {
    pub key: BytesN<32>,
    pub token: Address,
    pub recipients: Vec<Address>,
    pub per_payment: i128,
    pub per_day: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Spent {
    pub day: u64,
    pub passkey: i128,
    pub agent: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Rotation {
    pub slot: u32,
    pub new: Orak,
    pub eta: u64,
    /// enough friends asked for it, not the account's own passkey or Orak
    pub by_friends: bool,
}

/// A key rotation was proposed; it can be finished at `eta`.
#[contractevent(topics = ["orak", "rotation_proposed"])]
pub struct RotationProposed {
    #[topic]
    pub slot: u32,
    pub eta: u64,
}

#[contractevent(topics = ["orak", "rotation_cancelled"])]
pub struct RotationCancelled {}

#[contractevent(topics = ["orak", "rotation_finished"])]
pub struct RotationFinished {
    #[topic]
    pub slot: u32,
}

#[contracttype]
#[derive(Clone)]
enum Key {
    Config,
    Agent,
    Spent,
    Rotation,
    Friends,
    Lock,
}

#[contract]
pub struct OrakAccount;

fn config(env: &Env) -> Config {
    env.storage().instance().get(&Key::Config).unwrap()
}

fn today(env: &Env) -> u64 {
    env.ledger().timestamp() / DAY_SECS
}

fn spent(env: &Env) -> Spent {
    let d = today(env);
    match env.storage().instance().get::<_, Spent>(&Key::Spent) {
        Some(s) if s.day == d => s,
        _ => Spent { day: d, passkey: 0, agent: 0 },
    }
}

fn check_config(c: &Config) -> Result<(), Error> {
    let n = c.oraks.len();
    if n == 0 || n > MAX_ORAKS || c.threshold == 0 || c.threshold > n || c.daily_limit < 0 {
        return Err(Error::BadConfig);
    }
    #[cfg(feature = "falcon")]
    if c.oraks.iter().any(|o| !falcon::is_key(&o)) {
        return Err(Error::BadConfig);
    }
    Ok(())
}

/// A key swap names a slot the account has, and an Orak that isn't in it yet: one device must never count as two.
fn check_new_orak(c: &Config, slot: u32, new: &Orak) -> Result<(), Error> {
    if slot >= c.oraks.len() {
        return Err(Error::UnknownDevice);
    }
    if c.oraks.iter().any(|o| o.ed == new.ed || o.pq == new.pq) {
        return Err(Error::BadConfig);
    }
    #[cfg(feature = "falcon")]
    if !falcon::is_key(new) || c.oraks.iter().any(|o| o.falcon == new.falcon) {
        return Err(Error::BadConfig);
    }
    Ok(())
}

fn bump(env: &Env) {
    env.storage().instance().extend_ttl(BUMP, KEEP);
}

#[contractimpl]
impl OrakAccount {
    pub fn __constructor(
        env: Env,
        oraks: Vec<Orak>,
        threshold: u32,
        passkey: Option<BytesN<65>>,
        limit_token: Address,
        daily_limit: i128,
        timelock: u64,
    ) -> Result<(), Error> {
        let c = Config { oraks, threshold, passkey, limit_token, daily_limit, timelock };
        check_config(&c)?;
        env.storage().instance().set(&Key::Config, &c);
        bump(&env);
        Ok(())
    }

    // ---- reads

    pub fn config(env: Env) -> Config {
        config(&env)
    }

    pub fn agent(env: Env) -> Option<AgentPolicy> {
        env.storage().instance().get(&Key::Agent)
    }

    pub fn spent_today(env: Env) -> Spent {
        spent(&env)
    }

    pub fn rotation(env: Env) -> Option<Rotation> {
        env.storage().instance().get(&Key::Rotation)
    }

    // ---- changes (each needs the account's own auth: an Orak approval, see __check_auth)

    pub fn set_passkey(env: Env, passkey: Option<BytesN<65>>) {
        env.current_contract_address().require_auth();
        let mut c = config(&env);
        c.passkey = passkey;
        env.storage().instance().set(&Key::Config, &c);
    }

    pub fn set_daily_limit(env: Env, daily_limit: i128) -> Result<(), Error> {
        env.current_contract_address().require_auth();
        let mut c = config(&env);
        c.daily_limit = daily_limit;
        check_config(&c)?;
        env.storage().instance().set(&Key::Config, &c);
        Ok(())
    }

    pub fn set_agent(env: Env, agent: Option<AgentPolicy>) -> Result<(), Error> {
        env.current_contract_address().require_auth();
        match agent {
            Some(a) => {
                if a.per_payment <= 0 || a.per_day < a.per_payment || a.recipients.is_empty() {
                    return Err(Error::BadConfig);
                }
                env.storage().instance().set(&Key::Agent, &a);
            }
            None => env.storage().instance().remove(&Key::Agent),
        }
        Ok(())
    }

    /// Start replacing the Orak in `slot` (a lost or retired device). A
    /// passkey may propose; it only takes effect after the timelock.
    pub fn propose_rotation(env: Env, slot: u32, new: Orak) -> Result<Rotation, Error> {
        env.current_contract_address().require_auth();
        let c = config(&env);
        check_new_orak(&c, slot, &new)?;
        if env.storage().instance().has(&Key::Rotation) {
            return Err(Error::RotationPending);
        }
        let r = Rotation { slot, new, eta: env.ledger().timestamp() + c.timelock, by_friends: false };
        env.storage().instance().set(&Key::Rotation, &r);
        RotationProposed { slot, eta: r.eta }.publish(&env);
        Ok(r)
    }

    /// Cancel a pending rotation, whoever asked for it, and the friends' votes for one. Needs an Orak approval.
    pub fn cancel_rotation(env: Env) -> Result<(), Error> {
        env.current_contract_address().require_auth();
        if !env.storage().instance().has(&Key::Rotation) && friends::friends(&env).votes.is_empty() {
            return Err(Error::NoRotation);
        }
        env.storage().instance().remove(&Key::Rotation);
        friends::next_round(&env);
        RotationCancelled {}.publish(&env);
        Ok(())
    }

    /// Anyone may finish a rotation once its timelock has passed.
    pub fn finish_rotation(env: Env) -> Result<(), Error> {
        let r: Rotation = env.storage().instance().get(&Key::Rotation).ok_or(Error::NoRotation)?;
        let now = env.ledger().timestamp();
        if now < r.eta {
            return Err(Error::TimelockActive);
        }
        // Friends said that something is wrong: only what enough of them asked for gets past their lock.
        if !r.by_friends && friends::lock(&env).is_some_and(|l| now < l.at + friends::LOCK_HOLDS) {
            return Err(Error::Locked);
        }
        let mut c = config(&env);
        c.oraks.set(r.slot, r.new);
        env.storage().instance().set(&Key::Config, &c);
        env.storage().instance().remove(&Key::Rotation);
        friends::next_round(&env);
        RotationFinished { slot: r.slot }.publish(&env);
        Ok(())
    }
}

/// `"<domain>" || payload`, the message an ed25519 key signs.
fn domain_msg(env: &Env, domain: &[u8], payload: &Hash<32>) -> Bytes {
    let mut m = Bytes::from_slice(env, domain);
    m.append(&Bytes::from_array(env, &payload.to_array()));
    m
}

fn verify_oraks(env: &Env, c: &Config, payload: &Hash<32>, sigs: &Vec<OrakSig>) -> Result<(), Error> {
    // Structure first, so a refusal says why before any crypto runs.
    let mut last: Option<u32> = None;
    for s in sigs.iter() {
        if s.device >= c.oraks.len() || last.is_some_and(|l| s.device <= l) {
            return Err(Error::UnknownDevice);
        }
        if s.pq.is_none() {
            return Err(Error::PqSignatureMissing);
        }
        last = Some(s.device);
    }
    if sigs.len() < c.threshold {
        return Err(Error::BelowThreshold);
    }
    let ed_msg = domain_msg(env, ORAK_CONTEXT, payload);
    let pq_msg = Bytes::from_array(env, &payload.to_array());
    let ctx = Bytes::from_slice(env, ORAK_CONTEXT);
    for s in sigs.iter() {
        let o = c.oraks.get_unchecked(s.device);
        // Both trap (and the auth fails) unless the signature verifies.
        env.crypto().ed25519_verify(&o.ed, &ed_msg, &s.ed);
        #[cfg(not(feature = "falcon"))]
        env.crypto().ml_dsa_65_verify(&o.pq, &pq_msg, &s.pq.unwrap(), &ctx);
        #[cfg(feature = "falcon")]
        falcon::verify_either(env, &o, &pq_msg, &s.pq.unwrap(), &ctx);
    }
    Ok(())
}

/// A `transfer(from, to, amount)` this account authorizes.
struct Transfer {
    token: Address,
    to: Address,
    amount: i128,
}

fn as_transfer(env: &Env, c: &ContractContext) -> Result<Option<Transfer>, Error> {
    if c.fn_name != Symbol::new(env, "transfer") {
        return Ok(None);
    }
    if c.args.len() != 3 {
        return Err(Error::BadTransfer);
    }
    let from = Address::try_from_val(env, &c.args.get_unchecked(0)).map_err(|_| Error::BadTransfer)?;
    let to = Address::try_from_val(env, &c.args.get_unchecked(1)).map_err(|_| Error::BadTransfer)?;
    let amount = i128::try_from_val(env, &c.args.get_unchecked(2)).map_err(|_| Error::BadTransfer)?;
    if from != env.current_contract_address() || amount <= 0 {
        return Err(Error::BadTransfer);
    }
    Ok(Some(Transfer { token: c.contract.clone(), to, amount }))
}

fn is_self_call(env: &Env, c: &ContractContext, name: &str) -> bool {
    c.contract == env.current_contract_address() && c.fn_name == Symbol::new(env, name)
}

#[contractimpl]
impl CustomAccountInterface for OrakAccount {
    type Signature = Proof;
    type Error = Error;

    fn __check_auth(env: Env, payload: Hash<32>, proof: Proof, contexts: Vec<Context>) -> Result<(), Error> {
        bump(&env);
        let c = config(&env);
        let locked = friends::lock(&env).is_some();
        match proof {
            Proof::Orak(sigs) => verify_oraks(&env, &c, &payload, &sigs),

            Proof::Passkey(p) => {
                let key = c.passkey.clone().ok_or(Error::NoPasskey)?;
                let mut total: i128 = 0;
                for ctx in contexts.iter() {
                    let Context::Contract(cc) = ctx else { return Err(Error::NeedsOrak) };
                    if is_self_call(&env, &cc, "propose_rotation") {
                        continue; // also while it is locked: finish_rotation holds it back then
                    }
                    if locked {
                        return Err(Error::Locked);
                    }
                    match as_transfer(&env, &cc)? {
                        Some(t) if t.token == c.limit_token => {
                            total = total.checked_add(t.amount).ok_or(Error::BadTransfer)?
                        }
                        _ => return Err(Error::NeedsOrak),
                    }
                }
                let mut s = spent(&env);
                let after = s.passkey.checked_add(total).ok_or(Error::OverDailyLimit)?;
                if after > c.daily_limit {
                    return Err(Error::OverDailyLimit);
                }
                webauthn::verify(&env, &key, &payload, &p)?;
                s.passkey = after;
                env.storage().instance().set(&Key::Spent, &s);
                Ok(())
            }

            Proof::Agent(sig) => {
                let a: AgentPolicy = env.storage().instance().get(&Key::Agent).ok_or(Error::NoAgent)?;
                if locked {
                    return Err(Error::Locked);
                }
                let mut total: i128 = 0;
                for ctx in contexts.iter() {
                    let Context::Contract(cc) = ctx else { return Err(Error::NeedsOrak) };
                    let Some(t) = as_transfer(&env, &cc)? else { return Err(Error::NeedsOrak) };
                    if t.token != a.token {
                        return Err(Error::NeedsOrak);
                    }
                    if !a.recipients.contains(&t.to) {
                        return Err(Error::NotAllowlisted);
                    }
                    if t.amount > a.per_payment {
                        return Err(Error::OverAgentCap);
                    }
                    total = total.checked_add(t.amount).ok_or(Error::OverAgentCap)?;
                }
                let mut s = spent(&env);
                let after = s.agent.checked_add(total).ok_or(Error::OverAgentCap)?;
                if after > a.per_day {
                    return Err(Error::OverAgentCap);
                }
                env.crypto().ed25519_verify(&a.key, &domain_msg(&env, AGENT_CONTEXT, &payload), &sig);
                s.agent = after;
                env.storage().instance().set(&Key::Spent, &s);
                Ok(())
            }
        }
    }
}
