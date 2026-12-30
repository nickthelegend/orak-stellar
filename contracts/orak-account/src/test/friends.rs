//! Friends who lock the account and bring it back. A friend here is a classic Stellar account in the test ledger that signs
//! its own auth entry with ed25519, or an Orak account of its own; nobody's approval is mocked.
use super::*;
use crate::friends::{Friends, Lock, LOCK_HOLDS, VOTE_LASTS};
use soroban_sdk::testutils::storage::Instance as _;
use std::{rc::Rc, sync::atomic::{AtomicI64, Ordering}};

const WAIT: u64 = 3_600; // the fixture's timelock

fn nonce() -> i64 {
    static N: AtomicI64 = AtomicI64::new(10_000);
    N.fetch_add(1, Ordering::Relaxed)
}

/// Somebody with an ordinary Stellar account.
struct Person {
    key: EdKey,
    at: Address,
}

fn person(env: &Env, n: u8) -> Person {
    let key = EdKey::from_bytes(&[n; 32]);
    let id = xdr::AccountId(xdr::PublicKey::PublicKeyTypeEd25519(xdr::Uint256(key.verifying_key().to_bytes())));
    let entry = xdr::LedgerEntry {
        last_modified_ledger_seq: 0,
        data: xdr::LedgerEntryData::Account(xdr::AccountEntry {
            account_id: id.clone(),
            balance: 10_000_000,
            seq_num: xdr::SequenceNumber(0),
            num_sub_entries: 0,
            inflation_dest: None,
            flags: 0,
            home_domain: Default::default(),
            thresholds: xdr::Thresholds([1, 0, 0, 0]),
            signers: Default::default(),
            ext: xdr::AccountEntryExt::V0,
        }),
        ext: xdr::LedgerEntryExt::V0,
    };
    let at = xdr::LedgerKey::Account(xdr::LedgerKeyAccount { account_id: id.clone() });
    env.host().add_ledger_entry(&Rc::new(at), &Rc::new(entry), None).unwrap();
    Person { key, at: Address::try_from_val(env, &ScAddress::Account(id)).unwrap() }
}

fn call(t: &T, name: &str, args: &[ScVal]) -> SorobanAuthorizedInvocation {
    SorobanAuthorizedInvocation {
        function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
            contract_address: sc_address(&t.env, &t.account),
            function_name: name.try_into().unwrap(),
            args: args.to_vec().try_into().unwrap(),
        }),
        sub_invocations: Default::default(),
    }
}

/// `who` approves one call of the account, signed by `key` the way any Stellar wallet does it.
fn signed_by(t: &T, who: &Address, key: &EdKey, inv: SorobanAuthorizedInvocation) -> SorobanAuthorizationEntry {
    let nonce = nonce();
    let p = payload_for(t, nonce, t.env.ledger().sequence() + 100, &inv);
    let bytes = |b: &[u8]| ScVal::Bytes(xdr::ScBytes(b.to_vec().try_into().unwrap()));
    let map = xdr::ScMap::sorted_from([
        (ScVal::Symbol("public_key".try_into().unwrap()), bytes(&key.verifying_key().to_bytes())),
        (ScVal::Symbol("signature".try_into().unwrap()), bytes(&key.sign(&p).to_bytes())),
    ])
    .unwrap();
    SorobanAuthorizationEntry {
        credentials: SorobanCredentials::Address(SorobanAddressCredentials {
            address: sc_address(&t.env, who),
            nonce,
            signature_expiration_ledger: t.env.ledger().sequence() + 100,
            signature: ScVal::Vec(Some(xdr::ScVec(std::vec![ScVal::Map(Some(map))].try_into().unwrap()))),
        }),
        root_invocation: inv,
    }
}

type Got<V> = Result<V, Option<Error>>;
/// The contract's own error, or None when the host refused (a signature that doesn't fit).
fn got<V, C, E: Into<InvokeError>>(r: Result<Result<V, C>, Result<Error, E>>) -> Got<V> {
    match r {
        Ok(Ok(v)) => Ok(v),
        Err(Ok(e)) => Err(Some(e)),
        _ => Err(None),
    }
}

fn vote_args(t: &T, who: &Address, round: u32, slot: u32, new: &Orak) -> [ScVal; 4] {
    [sv(&t.env, who.clone()), sv(&t.env, round), sv(&t.env, slot), sv(&t.env, new.clone())]
}
fn votes_in(t: &T, p: &Person, round: u32, slot: u32, new: &Orak) -> Got<Option<u64>> {
    t.env.set_auths(&[signed_by(t, &p.at, &p.key, call(t, "bring_back", &vote_args(t, &p.at, round, slot, new)))]);
    got(t.client().try_bring_back(&p.at, &round, &slot, new))
}
/// A vote for slot 0, in the round that is on now.
fn votes(t: &T, p: &Person, new: &Orak) -> Got<Option<u64>> {
    votes_in(t, p, t.client().friends().round, 0, new)
}
fn locks(t: &T, p: &Person) -> Got<()> {
    t.env.set_auths(&[signed_by(t, &p.at, &p.key, call(t, "friend_lock", &[sv(&t.env, p.at.clone())]))]);
    got(t.client().try_friend_lock(&p.at))
}
/// Every Orak the account asks for approves the call that comes next.
fn oraks_approve(t: &T, by: &[(u32, &Device)], name: &str, args: &[ScVal]) {
    call_signed(t, nonce(), name, args.to_vec(), |p| orak(t, by.iter().map(|(slot, d)| d.approve(&t.env, *slot, p)).collect()));
}
fn owner(t: &T) -> [(u32, &Device); 1] {
    [(0, &t.devices[0])]
}
fn sets(t: &T, who: &[&Address], need: u32) -> Got<()> {
    let mut v = Vec::new(&t.env);
    for a in who {
        v.push_back((*a).clone());
    }
    oraks_approve(t, &owner(t), "set_friends", &[sv(&t.env, v.clone()), sv(&t.env, need)]);
    got(t.client().try_set_friends(&v, &need))
}
fn cancels(t: &T) -> Got<()> {
    oraks_approve(t, &owner(t), "cancel_rotation", &[]);
    got(t.client().try_cancel_rotation())
}
fn unlocks(t: &T, by: &Device) -> Got<()> {
    oraks_approve(t, &[(0, by)], "unlock", &[]);
    got(t.client().try_unlock())
}
fn passkey_swaps(t: &T, new: &Orak) -> Got<u64> {
    call_signed(t, nonce(), "propose_rotation", std::vec![sv(&t.env, 0u32), sv(&t.env, new.clone())], |p| {
        Proof::Passkey(t.passkey.assert(&t.env, p))
    });
    got(t.client().try_propose_rotation(&0, new)).map(|r| r.eta)
}
/// Anybody may: it takes no approval at all.
fn finishes(t: &T) -> Got<()> {
    t.env.set_auths(&[]);
    got(t.client().try_finish_rotation())
}
fn passes(t: &T, secs: u64) {
    t.env.ledger().with_mut(|l| l.timestamp += secs);
}
fn passkey_pays(t: &T) -> AuthResult {
    check(t, Proof::Passkey(t.passkey.assert(&t.env, &PAYLOAD)), std::vec![transfer_ctx(t, &t.xlm, &t.alice, XLM)])
}
fn agent_pays(t: &T) -> AuthResult {
    check(t, agent_proof(t, &PAYLOAD), std::vec![transfer_ctx(t, &t.xlm, &t.merchant, XLM)])
}
fn orak_pays(t: &T, d: &Device) -> AuthResult {
    check(t, orak(t, std::vec![d.approve(&t.env, 0, &PAYLOAD)]), std::vec![transfer_ctx(t, &t.xlm, &t.alice, 900 * XLM)])
}

/// An account whose owner picked Mia, Sam and Dad; any two of them bring it back.
struct F {
    t: T,
    mia: Person,
    sam: Person,
    dad: Person,
    stranger: Person,
    fresh: Device,
    new: Orak,
}
fn setup_friends() -> F {
    let t = setup();
    let [mia, sam, dad, stranger] = [61, 62, 63, 66].map(|n| person(&t.env, n));
    assert_eq!(sets(&t, &[&mia.at, &sam.at, &dad.at], 2), Ok(()));
    let fresh = Device::new(55);
    let new = fresh.orak(&t.env);
    F { t, mia, sam, dad, stranger, fresh, new }
}

// ------------------------------------------------------------------ the list

#[test]
fn the_list_is_two_to_five_different_people_and_at_least_two_agree() {
    let t = setup();
    let p: StdVec<Person> = (61..67).map(|n| person(&t.env, n)).collect();
    let a: StdVec<&Address> = p.iter().map(|x| &x.at).collect();
    let bad = Err(Some(Error::BadFriends));
    assert_eq!(sets(&t, &a[..1], 1), bad, "one friend");
    assert_eq!(sets(&t, &a[..6], 2), bad, "six friends");
    assert_eq!(sets(&t, &a[..3], 1), bad, "one is enough");
    assert_eq!(sets(&t, &a[..3], 0), bad, "nobody has to agree");
    assert_eq!(sets(&t, &a[..3], 4), bad, "more than there are");
    assert_eq!(sets(&t, &[], 2), bad, "nobody, and two agree");
    assert_eq!(sets(&t, &[a[0], a[1], a[0]], 2), bad, "the same friend twice");
    assert_eq!(sets(&t, &[a[0], &t.account], 2), bad, "the account itself");
    assert_eq!(t.client().friends(), Friends { who: Vec::new(&t.env), need: 0, round: 0, votes: Vec::new(&t.env) });
    for (n, need) in [(2, 2), (3, 2), (5, 5), (0, 0)] {
        assert_eq!(sets(&t, &a[..n], need), Ok(()));
        assert_eq!((t.client().friends().who.len(), t.client().friends().need), (n as u32, need));
    }
}

#[test]
fn an_account_without_a_waiting_time_takes_no_friends() {
    let mut t = setup();
    let none: Option<BytesN<65>> = None;
    t.account = t.env.register(OrakAccount, (vec![&t.env, t.devices[0].orak(&t.env)], 1u32, none, t.xlm.clone(), 0i128, 0u64));
    let (a, b) = (person(&t.env, 61), person(&t.env, 62));
    assert_eq!(sets(&t, &[&a.at, &b.at], 2), Err(Some(Error::BadFriends)));
}

#[test]
fn only_an_orak_sets_friends_unlocks_and_cancels() {
    let f = setup_friends();
    let t = &f.t;
    let who = vec![&t.env, f.stranger.at.clone(), f.mia.at.clone()];
    assert_eq!(locks(t, &f.mia), Ok(()));
    for (name, args) in [("set_friends", (who.clone(), 2u32).into_val(&t.env)), ("unlock", vec![&t.env]), ("cancel_rotation", vec![&t.env])] {
        for locked in [false, true] {
            let refused = err(if locked { Error::Locked } else { Error::NeedsOrak });
            t.env.as_contract(&t.account, || {
                let i = t.env.storage().instance();
                if locked { i.set(&Key::Lock, &Lock { by: f.mia.at.clone(), at: 1 }) } else { i.remove(&Key::Lock) }
            });
            let ctx = || std::vec![self_ctx(t, name, args.clone())];
            assert_eq!(check(t, Proof::Passkey(t.passkey.assert(&t.env, &PAYLOAD)), ctx()), refused, "{name}, passkey");
            assert_eq!(check(t, agent_proof(t, &PAYLOAD), ctx()), refused, "{name}, agent");
        }
    }
    // a friend's own signature is no approval of the account, while there is something to unlock and to cancel
    assert_eq!(votes(t, &f.sam, &f.new), Ok(None));
    assert!(t.client().locked().is_some());
    for (name, args) in [("set_friends", std::vec![sv(&t.env, who.clone()), sv(&t.env, 2u32)]), ("unlock", std::vec![]), ("cancel_rotation", std::vec![])] {
        for as_who in [&f.mia.at, &t.account] {
            t.env.set_auths(&[signed_by(t, as_who, &f.mia.key, call(t, name, &args))]);
            let r = match name {
                "set_friends" => got(t.client().try_set_friends(&who, &2)),
                "unlock" => got(t.client().try_unlock()),
                _ => got(t.client().try_cancel_rotation()),
            };
            assert_eq!(r, Err(None), "{name} by a friend: the host has no approval for it");
        }
    }
    assert_eq!((t.client().friends().who.len(), t.client().friends().votes.len(), t.client().locked().is_some()), (3, 1, true));
}

// ------------------------------------------------------------------ the lock

#[test]
fn any_one_friend_stops_the_passkey_and_the_agent_and_only_the_orak_unlocks() {
    let f = setup_friends();
    let t = &f.t;
    assert_eq!((passkey_pays(t), agent_pays(t)), (Ok(()), Ok(())));
    assert_eq!(unlocks(t, &t.devices[0]), Err(Some(Error::NotLocked)));
    assert_eq!(locks(t, &f.dad), Ok(()));
    assert_eq!(t.client().locked(), Some(Lock { by: f.dad.at.clone(), at: t.env.ledger().timestamp() }));
    assert_eq!((passkey_pays(t), agent_pays(t)), (err(Error::Locked), err(Error::Locked)));
    // the Orak still does everything
    assert_eq!(orak_pays(t, &t.devices[0]), Ok(()));
    let e = signed_transfer(t, nonce(), &t.alice, 250 * XLM, |p| orak(t, std::vec![t.devices[0].approve(&t.env, 0, p)]));
    t.env.set_auths(&[e]);
    t.tok(&t.xlm).transfer(&t.account, &t.alice, &(250 * XLM));
    // a day later it is still locked: nothing but the Orak ends it
    passes(t, 400 * DAY_SECS);
    assert_eq!((passkey_pays(t), agent_pays(t)), (err(Error::Locked), err(Error::Locked)));
    assert_eq!(unlocks(t, &t.devices[0]), Ok(()));
    assert_eq!((passkey_pays(t), agent_pays(t), t.client().locked()), (Ok(()), Ok(()), None));
}

#[test]
fn a_second_lock_changes_nothing() {
    let f = setup_friends();
    assert_eq!(locks(&f.t, &f.mia), Ok(()));
    let first = f.t.client().locked();
    passes(&f.t, DAY_SECS);
    assert_eq!(locks(&f.t, &f.sam), Err(Some(Error::Locked)));
    assert_eq!(f.t.client().locked(), first);
}

// ------------------------------------------------------------------ who is no friend

#[test]
fn a_stranger_can_neither_lock_nor_vote() {
    let f = setup_friends();
    let t = &f.t;
    assert_eq!(locks(t, &f.stranger), Err(Some(Error::NotFriend)));
    assert_eq!(votes(t, &f.stranger, &f.new), Err(Some(Error::NotFriend)));
    // in Mia's name, with the stranger's key
    let as_mia = Person { key: EdKey::from_bytes(&[66; 32]), at: f.mia.at.clone() };
    assert_eq!(locks(t, &as_mia), Err(None));
    assert_eq!(votes(t, &as_mia, &f.new), Err(None));
    // Mia's name, and nobody's approval
    t.env.set_auths(&[]);
    assert!(t.client().try_friend_lock(&f.mia.at).is_err());
    assert_eq!((t.client().locked(), t.client().friends().votes.len()), (None, 0));
}

#[test]
fn an_account_without_friends_can_neither_be_locked_nor_brought_back() {
    let t = setup();
    let mia = person(&t.env, 61);
    assert_eq!(locks(&t, &mia), Err(Some(Error::NotFriend)));
    assert_eq!(votes(&t, &mia, &Device::new(55).orak(&t.env)), Err(Some(Error::NotFriend)));
}

#[test]
fn all_friends_together_move_no_money() {
    let f = setup_friends();
    let t = &f.t;
    let inv = transfer_invocation(t, &t.xlm, &f.mia.at, XLM);
    let all: StdVec<_> = [&f.mia, &f.sam, &f.dad]
        .iter()
        .flat_map(|p| [signed_by(t, &p.at, &p.key, inv.clone()), signed_by(t, &t.account, &p.key, inv.clone())])
        .collect();
    t.env.set_auths(&all);
    assert!(t.tok(&t.xlm).try_transfer(&t.account, &f.mia.at, &XLM).is_err());
    assert_eq!(t.tok(&t.xlm).balance(&t.account), 1_000 * XLM);
}

// ------------------------------------------------------------------ bringing it back

#[test]
fn two_friends_bring_it_back_after_the_wait_and_the_new_orak_unlocks() {
    let f = setup_friends();
    let t = &f.t;
    assert_eq!(locks(t, &f.mia), Ok(()));
    assert_eq!(votes(t, &f.mia, &f.new), Ok(None));
    assert_eq!(t.client().rotation(), None);
    let eta = t.env.ledger().timestamp() + WAIT;
    assert_eq!(votes(t, &f.sam, &f.new), Ok(Some(eta)));
    let r = t.client().rotation().unwrap();
    assert_eq!((r.slot, r.new, r.eta, r.by_friends), (0, f.new.clone(), eta, true));
    // until then the old Orak pays and the new one doesn't
    assert_eq!(orak_pays(t, &t.devices[0]), Ok(()));
    assert_trapped(orak_pays(t, &f.fresh), "the new Orak, too early");
    passes(t, WAIT - 1);
    assert_eq!(finishes(t), Err(Some(Error::TimelockActive)));
    passes(t, 1);
    assert_eq!(finishes(t), Ok(()));
    assert_eq!(t.client().rotation(), None);
    assert_eq!(orak_pays(t, &f.fresh), Ok(()));
    assert_trapped(orak_pays(t, &t.devices[0]), "the old Orak");
    // finishing doesn't unlock: whoever has the old phone may have the passkey too
    assert_eq!(passkey_pays(t), err(Error::Locked));
    assert_eq!(unlocks(t, &f.fresh), Ok(()));
    assert_eq!(passkey_pays(t), Ok(()));
}

#[test]
fn the_old_orak_cancels_until_the_last_second_and_every_vote_is_gone() {
    let f = setup_friends();
    let t = &f.t;
    assert_eq!(cancels(t), Err(Some(Error::NoRotation)));
    // one vote is enough to cancel something
    assert_eq!(votes(t, &f.mia, &f.new), Ok(None));
    assert_eq!(cancels(t), Ok(()));
    assert_eq!(t.client().friends().votes.len(), 0);
    // and so is a bring-back whose wait is over, as long as nobody finished it
    assert!(matches!((votes(t, &f.mia, &f.new), votes(t, &f.sam, &f.new)), (Ok(None), Ok(Some(_)))));
    passes(t, 2 * WAIT);
    assert_eq!(cancels(t), Ok(()));
    assert_eq!((t.client().rotation(), finishes(t)), (None, Err(Some(Error::NoRotation))));
    // the same friends may ask again, from nothing, and wait the whole time again
    assert_eq!(votes(t, &f.sam, &f.new), Ok(None));
    assert_eq!(votes(t, &f.dad, &f.new), Ok(Some(t.env.ledger().timestamp() + WAIT)));
}

#[test]
fn enough_friends_take_an_account_that_nobody_watches() {
    // the price of the feature, written down in SECURITY.md: the wait and the notice are the whole protection
    let f = setup_friends();
    assert!(matches!((votes(&f.t, &f.sam, &f.new), votes(&f.t, &f.dad, &f.new)), (Ok(None), Ok(Some(_)))));
    passes(&f.t, WAIT);
    assert_eq!((finishes(&f.t), orak_pays(&f.t, &f.fresh)), (Ok(()), Ok(())));
}

#[test]
fn one_dishonest_friend_is_a_nuisance_and_never_a_thief() {
    let f = setup_friends();
    let t = &f.t;
    assert_eq!(locks(t, &f.mia), Ok(()));
    assert_eq!(votes(t, &f.mia, &f.new), Ok(None));
    assert_eq!(votes(t, &f.mia, &f.new), Err(Some(Error::AlreadyVoted)));
    passes(t, 400 * DAY_SECS);
    assert_eq!(finishes(t), Err(Some(Error::NoRotation)));
    assert_eq!(votes(t, &f.mia, &f.new), Ok(None), "her own old vote is no second one");
    assert_eq!(orak_pays(t, &t.devices[0]), Ok(()));
    // the owner puts her out, unlocks, and she can't come back
    assert_eq!(sets(t, &[&f.sam.at, &f.dad.at], 2), Ok(()));
    assert_eq!(unlocks(t, &t.devices[0]), Ok(()));
    assert_eq!((locks(t, &f.mia), votes(t, &f.mia, &f.new)), (Err(Some(Error::NotFriend)), Err(Some(Error::NotFriend))));
}

#[test]
fn votes_for_different_oraks_or_slots_never_add_up() {
    let f = setup_friends();
    let t = &f.t;
    let other = Device::new(56).orak(&t.env);
    assert_eq!((votes(t, &f.mia, &f.new), votes(t, &f.sam, &other)), (Ok(None), Ok(None)));
    // a new Orak made of one's ed25519 key and the other's ML-DSA key is a third one
    let mixed = Orak { ed: f.new.ed.clone(), pq: other.pq.clone() };
    assert_eq!(votes(t, &f.dad, &mixed), Ok(None));
    assert_eq!((t.client().rotation(), t.client().friends().votes.len()), (None, 3));
    // Sam sees that he had the wrong one: his vote moves, it doesn't count twice
    assert_eq!(votes(t, &f.sam, &f.new), Ok(Some(t.env.ledger().timestamp() + WAIT)));
    assert_eq!(t.client().rotation().unwrap().new, f.new);

    let t = &setup_n(3, 2);
    let (a, b) = (person(&t.env, 61), person(&t.env, 62));
    let who = vec![&t.env, a.at.clone(), b.at.clone()];
    oraks_approve(t, &[(0, &t.devices[0]), (1, &t.devices[1])], "set_friends", &[sv(&t.env, who.clone()), sv(&t.env, 2u32)]);
    t.client().set_friends(&who, &2);
    let new = f.fresh.orak(&t.env);
    assert_eq!((votes_in(t, &a, 1, 0, &new), votes_in(t, &b, 1, 2, &new)), (Ok(None), Ok(None)));
    assert_eq!(t.client().rotation(), None);
}

#[test]
fn a_vote_lasts_seven_days() {
    let f = setup_friends();
    assert_eq!(votes(&f.t, &f.mia, &f.new), Ok(None));
    passes(&f.t, VOTE_LASTS);
    assert_eq!(votes(&f.t, &f.sam, &f.new), Ok(None), "Mia's is over");
    passes(&f.t, VOTE_LASTS - 1);
    assert!(matches!(votes(&f.t, &f.dad, &f.new), Ok(Some(_))), "Sam's still counts");
}

#[test]
fn a_new_list_starts_from_nothing_and_waits_for_a_cancel() {
    let f = setup_friends();
    let t = &f.t;
    let round = t.client().friends().round;
    // Mia votes; Sam signs a vote that somebody holds back
    assert_eq!(votes(t, &f.mia, &f.new), Ok(None));
    let held = signed_by(t, &f.sam.at, &f.sam.key, call(t, "bring_back", &vote_args(t, &f.sam.at, round, 0, &f.new)));
    let send_held = || {
        t.env.set_auths(&[held.clone()]);
        got(t.client().try_bring_back(&f.sam.at, &round, &0, &f.new))
    };
    // the same people, set again: Mia's vote is gone, and Sam's signature is for the old round
    assert_eq!(sets(t, &[&f.mia.at, &f.sam.at, &f.dad.at], 2), Ok(()));
    assert_eq!((t.client().friends().votes.len(), send_held()), (0, Err(Some(Error::OldRound))));
    // nor can it be sent as a vote in the round that is on now
    t.env.set_auths(&[held.clone()]);
    assert_eq!(got(t.client().try_bring_back(&f.sam.at, &(round + 1), &0, &f.new)), Err(None));
    // no new list while a bring-back waits; after the cancel there is one, and the held vote is still worth nothing
    assert!(matches!((votes(t, &f.mia, &f.new), votes(t, &f.dad, &f.new)), (Ok(None), Ok(Some(_)))));
    assert_eq!(sets(t, &[&f.sam.at, &f.dad.at], 2), Err(Some(Error::RotationPending)));
    assert_eq!(votes(t, &f.sam, &f.new), Err(Some(Error::RotationPending)));
    assert_eq!((cancels(t), sets(t, &[&f.sam.at, &f.dad.at], 2)), (Ok(()), Ok(())));
    assert_eq!((send_held(), t.client().rotation()), (Err(Some(Error::OldRound)), None));
}

#[test]
fn a_vote_works_once_and_on_one_account() {
    let f = setup_friends();
    let t = &f.t;
    let round = t.client().friends().round;
    let vote = signed_by(t, &f.mia.at, &f.mia.key, call(t, "bring_back", &vote_args(t, &f.mia.at, round, 0, &f.new)));
    t.env.set_auths(&[vote.clone()]);
    assert_eq!(got(t.client().try_bring_back(&f.mia.at, &round, &0, &f.new)), Ok(None));
    t.env.set_auths(&[vote.clone()]);
    assert_eq!(got(t.client().try_bring_back(&f.mia.at, &round, &0, &f.new)), Err(None), "the host used the nonce up");
    // the same friends on another account: a vote names the account it is for
    let two = setup_friends_on(t, &f);
    t.env.set_auths(&[signed_by(t, &f.mia.at, &f.mia.key, call(t, "bring_back", &vote_args(t, &f.mia.at, round, 0, &f.new)))]);
    assert_eq!(got(two.try_bring_back(&f.mia.at, &round, &0, &f.new)), Err(None));
    assert_eq!(two.friends().votes.len(), 0);
}
/// A second account with the same friends, set up in the store: only the votes are of interest here.
fn setup_friends_on<'a>(t: &'a T, f: &F) -> OrakAccountClient<'a> {
    let none: Option<BytesN<65>> = None;
    let id = t.env.register(OrakAccount, (vec![&t.env, t.devices[0].orak(&t.env)], 1u32, none, t.xlm.clone(), 0i128, WAIT));
    t.env.as_contract(&id, || {
        let who = vec![&t.env, f.mia.at.clone(), f.sam.at.clone()];
        t.env.storage().instance().set(&Key::Friends, &Friends { who, need: 2, round: 1, votes: Vec::new(&t.env) });
    });
    OrakAccountClient::new(&t.env, &id)
}

// ------------------------------------------------------------------ a thief with the passkey

#[test]
fn a_lock_holds_back_the_swap_of_a_stolen_passkey() {
    let f = setup_friends();
    let t = &f.t;
    let thief = Device::new(77);
    assert!(passkey_swaps(t, &thief.orak(&t.env)).is_ok());
    let locked_at = t.env.ledger().timestamp();
    assert_eq!(locks(t, &f.mia), Ok(()));
    passes(t, LOCK_HOLDS - 1);
    assert_eq!(finishes(t), Err(Some(Error::Locked)));
    // the friends don't have to wait for it: theirs takes its place, and the passkey can't ask again
    assert!(matches!((votes(t, &f.mia, &f.new), votes(t, &f.sam, &f.new)), (Ok(None), Ok(Some(_)))));
    assert_eq!(passkey_swaps(t, &thief.orak(&t.env)), Err(Some(Error::RotationPending)));
    passes(t, WAIT);
    assert_eq!((finishes(t), t.client().locked().unwrap().at), (Ok(()), locked_at), "still locked, and the friends' swap is in");
    assert_eq!(orak_pays(t, &f.fresh), Ok(()));
    assert_trapped(orak_pays(t, &thief), "the thief's Orak");
}

#[test]
fn a_lock_doesnt_freeze_an_account_for_good() {
    // the Orak is lost, the passkey is there, and the friend who locked it won't help: thirty days, then the old way back works
    let f = setup_friends();
    let t = &f.t;
    assert_eq!(locks(t, &f.mia), Ok(()));
    passes(t, LOCK_HOLDS - 1);
    assert!(passkey_swaps(t, &f.new).is_ok(), "asking is allowed");
    assert_eq!(locks(t, &f.mia), Err(Some(Error::Locked)), "and nobody makes the thirty days longer");
    passes(t, WAIT);
    assert_eq!((finishes(t), orak_pays(t, &f.fresh)), (Ok(()), Ok(())));
}

#[test]
fn unlocking_gives_a_held_back_swap_its_whole_wait_again() {
    let f = setup_friends();
    let t = &f.t;
    assert!(passkey_swaps(t, &f.new).is_ok());
    assert_eq!(locks(t, &f.mia), Ok(()));
    passes(t, 5 * WAIT);
    assert_eq!(unlocks(t, &t.devices[0]), Ok(()));
    assert_eq!(finishes(t), Err(Some(Error::TimelockActive)), "nobody finishes it behind the owner's back");
    assert_eq!((cancels(t), t.client().rotation()), (Ok(()), None));
    // a bring-back by the friends keeps its time: unlocking says nothing about it
    assert!(matches!((votes(t, &f.mia, &f.new), votes(t, &f.sam, &f.new)), (Ok(None), Ok(Some(_)))));
    let r = t.client().rotation();
    passes(t, WAIT / 2);
    assert_eq!((locks(t, &f.mia), unlocks(t, &t.devices[0])), (Ok(()), Ok(())));
    assert_eq!(t.client().rotation(), r);
}

#[test]
fn a_thief_with_the_passkey_and_one_friend_is_still_one_vote_short() {
    let f = setup_friends();
    let t = &f.t;
    let thief = Device::new(77).orak(&t.env);
    // the friend's vote and the passkey's own swap name the same Orak: neither helps the other
    assert_eq!(votes(t, &f.mia, &thief), Ok(None));
    let eta = passkey_swaps(t, &thief).unwrap();
    assert_eq!(votes(t, &f.mia, &thief), Err(Some(Error::AlreadyVoted)));
    let r = t.client().rotation().unwrap();
    assert_eq!((r.eta, r.by_friends), (eta, false));
    // so one honest friend's lock holds it back, and the Orak or two honest friends end it
    assert_eq!(locks(t, &f.sam), Ok(()));
    passes(t, WAIT);
    assert_eq!(finishes(t), Err(Some(Error::Locked)));
    assert!(matches!((votes(t, &f.sam, &f.new), votes(t, &f.dad, &f.new)), (Ok(None), Ok(Some(_)))));
    assert_eq!(t.client().rotation().unwrap().new, f.new);
}

#[test]
fn a_vote_doesnt_outlive_another_swap() {
    // Mia votes, then the owner's own passkey swap finishes: her vote was for the Orak before that
    let f = setup_friends();
    let t = &f.t;
    assert_eq!(votes(t, &f.mia, &f.new), Ok(None));
    assert!(passkey_swaps(t, &Device::new(56).orak(&t.env)).is_ok());
    passes(t, WAIT);
    assert_eq!(finishes(t), Ok(()));
    assert_eq!(votes(t, &f.sam, &f.new), Ok(None));
    assert_eq!(t.client().rotation(), None);
}

// ------------------------------------------------------------------ treasury, friends with an Orak, storage

#[test]
fn friends_of_a_treasury_replace_one_orak_and_two_cancel() {
    let t = &setup_n(3, 2);
    let (a, b) = (person(&t.env, 61), person(&t.env, 62));
    let who = vec![&t.env, a.at.clone(), b.at.clone()];
    let two = [(0, &t.devices[0]), (1, &t.devices[1])];
    oraks_approve(t, &two, "set_friends", &[sv(&t.env, who.clone()), sv(&t.env, 2u32)]);
    t.client().set_friends(&who, &2);
    let new = Device::new(55).orak(&t.env);
    assert_eq!(votes_in(t, &a, 1, 3, &new), Err(Some(Error::UnknownDevice)));
    // an Orak that is in the account already would count twice
    let twice = t.devices[1].orak(&t.env);
    assert_eq!(votes_in(t, &a, 1, 2, &twice), Err(Some(Error::BadConfig)));
    assert_eq!(votes_in(t, &a, 1, 2, &Orak { ed: new.ed.clone(), pq: twice.pq }), Err(Some(Error::BadConfig)));
    assert!(matches!((votes_in(t, &a, 1, 2, &new), votes_in(t, &b, 1, 2, &new)), (Ok(None), Ok(Some(_)))));
    oraks_approve(t, &two[..1], "cancel_rotation", &[]);
    assert!(t.client().try_cancel_rotation().is_err(), "one of its Oraks alone");
    oraks_approve(t, &two, "cancel_rotation", &[]);
    t.client().cancel_rotation();
    assert_eq!(t.client().rotation(), None);
}

#[test]
fn a_friend_can_have_an_orak_account_of_their_own() {
    let f = setup_friends();
    let t = &f.t;
    let theirs = Device::new(88);
    let pass = Passkey(P256Key::from_slice(&[0x44; 32]).unwrap());
    let ann = t.env.register(OrakAccount, (vec![&t.env, theirs.orak(&t.env)], 1u32, Some(pass.public(&t.env)), t.xlm.clone(), 50 * XLM, WAIT));
    assert_eq!(sets(t, &[&ann, &f.sam.at], 2), Ok(()));
    let by = |sign: &dyn Fn(&[u8; 32]) -> Proof| {
        let (inv, n) = (call(t, "friend_lock", &[sv(&t.env, ann.clone())]), nonce());
        let p = payload_for(t, n, t.env.ledger().sequence() + 100, &inv);
        let mut e = entry(t, n, inv, sign(&p));
        if let SorobanCredentials::Address(c) = &mut e.credentials {
            c.address = sc_address(&t.env, &ann);
        }
        t.env.set_auths(&[e]);
        got(t.client().try_friend_lock(&ann))
    };
    assert_eq!(by(&|p| Proof::Passkey(pass.assert(&t.env, p))), Err(None), "their passkey pays small amounts and nothing else");
    assert_eq!(by(&|p| orak(t, std::vec![theirs.approve(&t.env, 0, p)])), Ok(()));
    assert_eq!(t.client().locked().unwrap().by, ann);
}

#[test]
fn list_votes_and_lock_live_as_long_as_the_account() {
    let f = setup_friends();
    let t = &f.t;
    let ttl = || t.env.as_contract(&t.account, || t.env.storage().instance().get_ttl());
    assert_eq!(votes(t, &f.mia, &f.new), Ok(None));
    // nothing is kept anywhere else, so nothing can run out by itself; and a friend's call makes the account last, like the owner's
    for ledgers in [0, KEEP - BUMP + 10] {
        t.env.ledger().with_mut(|l| l.sequence_number += ledgers);
        let before = ttl();
        assert_eq!(locks(t, &f.mia), if ledgers == 0 { Ok(()) } else { Err(Some(Error::Locked)) });
        assert_eq!(ttl(), before, "a refused call changes nothing");
    }
    assert_eq!(votes(t, &f.dad, &Device::new(56).orak(&t.env)), Ok(None));
    assert_eq!(ttl(), KEEP);
    assert_eq!(t.client().friends().votes.len(), 2);
}
