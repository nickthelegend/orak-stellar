//! Trusted friends and family: they can lock the account and bring it back, and they can never spend, see or move money.
//!
//! * **The owner picks them** (`set_friends`, an Orak approval): 2 to 5 addresses and how many of them must agree.
//! * **Any one of them can lock** (`friend_lock`). While it is locked the passkey and the agent pay nothing. The Orak still does
//!   everything, and only the Orak unlocks. A key swap that friends didn't start can't finish for `LOCK_HOLDS`, so a stolen
//!   passkey can't take a locked account, and a dishonest friend can't freeze one for good.
//! * **Enough of them bring it back** (`bring_back`): each names the same new Orak. Then the account's own waiting time runs, as
//!   for any key swap (`finish_rotation`), and an Orak approval cancels it (`cancel_rotation`).
//!
//! A vote counts for one new Orak in one slot (its hash), in one round (`Friends::round`), for `VOTE_LASTS`. A new list, a
//! cancelled and a finished swap each start a new round, so no vote and no held-back signature goes over into the next one.
use soroban_sdk::{contractevent, contractimpl, contracttype, Address, Bytes, BytesN, Env, Vec};

use crate::{
    bump, check_new_orak, config, Error, Key, Orak, OrakAccount, OrakAccountArgs, OrakAccountClient, Rotation, RotationProposed,
    DAY_SECS,
};

const MIN_FRIENDS: u32 = 2;
const MAX_FRIENDS: u32 = 5;
/// A vote that found no second one in this time counts no more.
pub const VOTE_LASTS: u64 = 7 * DAY_SECS;
/// How long a lock holds back a key swap that friends didn't start.
pub const LOCK_HOLDS: u64 = 30 * DAY_SECS;

/// One friend's vote for one new Orak in one slot.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Vote {
    pub friend: Address,
    /// sha256 of the slot (4 bytes, big-endian), the ed25519 key and the ML-DSA-65 key
    pub orak: BytesN<32>,
    pub at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Friends {
    pub who: Vec<Address>,
    /// how many of them must name the same new Orak
    pub need: u32,
    /// votes are given in a round and count in no other
    pub round: u32,
    pub votes: Vec<Vote>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Lock {
    pub by: Address,
    pub at: u64,
}

#[contractevent(topics = ["orak", "friends_set"])]
pub struct FriendsSet {
    pub count: u32,
    pub need: u32,
}

#[contractevent(topics = ["orak", "locked"])]
pub struct Locked {
    #[topic]
    pub by: Address,
}

#[contractevent(topics = ["orak", "unlocked"])]
pub struct Unlocked {}

/// A friend named a new Orak. When enough of them have, `rotation_proposed` follows.
#[contractevent(topics = ["orak", "bring_back"])]
pub struct BringBack {
    #[topic]
    pub friend: Address,
    pub orak: BytesN<32>,
    pub votes: u32,
    pub need: u32,
}

pub(crate) fn friends(env: &Env) -> Friends {
    env.storage()
        .instance()
        .get(&Key::Friends)
        .unwrap_or_else(|| Friends { who: Vec::new(env), need: 0, round: 0, votes: Vec::new(env) })
}

pub(crate) fn lock(env: &Env) -> Option<Lock> {
    env.storage().instance().get(&Key::Lock)
}

/// Whatever was voted for is over: nothing given so far counts for what comes next.
pub(crate) fn next_round(env: &Env) {
    let mut f = friends(env);
    f.round += 1;
    f.votes = Vec::new(env);
    env.storage().instance().set(&Key::Friends, &f);
}

/// The friend's own approval comes first, then the list says whether it counts for anything.
fn the_friend(env: &Env, friend: &Address) -> Result<Friends, Error> {
    friend.require_auth();
    let f = friends(env);
    if !f.who.contains(friend) {
        return Err(Error::NotFriend);
    }
    bump(env);
    Ok(f)
}

fn orak_hash(env: &Env, slot: u32, new: &Orak) -> BytesN<32> {
    let mut b = Bytes::from_array(env, &slot.to_be_bytes());
    b.append(&Bytes::from(&new.ed));
    b.append(&Bytes::from(&new.pq));
    #[cfg(feature = "falcon")]
    b.append(&Bytes::from(&new.falcon));
    env.crypto().sha256(&b).to_bytes()
}

#[contractimpl]
impl OrakAccount {
    // ---- reads

    pub fn friends(env: Env) -> Friends {
        friends(&env)
    }

    pub fn locked(env: Env) -> Option<Lock> {
        lock(&env)
    }

    // ---- the owner: each needs the account's own auth, an Orak approval (see __check_auth)

    /// The whole list at once; an empty one with `need` 0 for no friends. Not while a bring-back is waiting: that one has to
    /// be cancelled by name first, so nobody takes a new list for the end of it.
    pub fn set_friends(env: Env, who: Vec<Address>, need: u32) -> Result<(), Error> {
        env.current_contract_address().require_auth();
        let n = who.len();
        if n > 0 || need > 0 {
            // with no waiting time, enough friends would have the account at once
            if !(MIN_FRIENDS..=MAX_FRIENDS).contains(&n) || need < MIN_FRIENDS || need > n || config(&env).timelock == 0 {
                return Err(Error::BadFriends);
            }
            for (i, a) in who.iter().enumerate() {
                if a == env.current_contract_address() || who.first_index_of(&a) != Some(i as u32) {
                    return Err(Error::BadFriends);
                }
            }
        }
        if env.storage().instance().get::<_, Rotation>(&Key::Rotation).is_some_and(|r| r.by_friends) {
            return Err(Error::RotationPending);
        }
        next_round(&env);
        let f = Friends { who, need, ..friends(&env) };
        env.storage().instance().set(&Key::Friends, &f);
        FriendsSet { count: n, need }.publish(&env);
        Ok(())
    }

    /// The passkey and the agent may pay again. A key swap that friends didn't start, and that the lock held back, waits its
    /// whole time once more: whoever unlocks can still cancel it.
    pub fn unlock(env: Env) -> Result<(), Error> {
        env.current_contract_address().require_auth();
        if lock(&env).is_none() {
            return Err(Error::NotLocked);
        }
        env.storage().instance().remove(&Key::Lock);
        Unlocked {}.publish(&env);
        if let Some(mut r) = env.storage().instance().get::<_, Rotation>(&Key::Rotation).filter(|r| !r.by_friends) {
            r.eta = r.eta.max(env.ledger().timestamp() + config(&env).timelock);
            env.storage().instance().set(&Key::Rotation, &r);
            RotationProposed { slot: r.slot, eta: r.eta }.publish(&env);
        }
        Ok(())
    }

    // ---- a friend: each needs that friend's own auth

    /// One friend is enough. Nothing here unlocks, and a second lock doesn't make the first one longer. (Not just `lock`: other
    /// contracts have one that takes an address too, and an Orak that shows this call to a friend must not mistake theirs for it.)
    pub fn friend_lock(env: Env, friend: Address) -> Result<(), Error> {
        the_friend(&env, &friend)?;
        if lock(&env).is_some() {
            return Err(Error::Locked);
        }
        env.storage().instance().set(&Key::Lock, &Lock { by: friend.clone(), at: env.ledger().timestamp() });
        Locked { by: friend }.publish(&env);
        Ok(())
    }

    /// One friend's vote for a new Orak in `slot`. The vote that makes it enough starts the wait, and gets the time it ends.
    /// It takes the place of a key swap that friends didn't start: a stolen passkey can't keep them out by asking first.
    pub fn bring_back(env: Env, friend: Address, round: u32, slot: u32, new: Orak) -> Result<Option<u64>, Error> {
        let mut f = the_friend(&env, &friend)?;
        if round != f.round {
            return Err(Error::OldRound);
        }
        if env.storage().instance().get::<_, Rotation>(&Key::Rotation).is_some_and(|r| r.by_friends) {
            return Err(Error::RotationPending);
        }
        let c = config(&env);
        check_new_orak(&c, slot, &new)?;
        let orak = orak_hash(&env, slot, &new);
        let now = env.ledger().timestamp();
        // a friend has one vote: a second one for the same Orak is refused, one for another Orak replaces the first
        let mut votes = Vec::new(&env);
        let mut same = 1;
        for v in f.votes.iter().filter(|v| now - v.at < VOTE_LASTS) {
            if v.friend == friend {
                if v.orak == orak {
                    return Err(Error::AlreadyVoted);
                }
                continue;
            }
            if v.orak == orak {
                same += 1;
            }
            votes.push_back(v);
        }
        BringBack { friend: friend.clone(), orak: orak.clone(), votes: same, need: f.need }.publish(&env);
        if same < f.need {
            votes.push_back(Vote { friend, orak, at: now });
            f.votes = votes;
            env.storage().instance().set(&Key::Friends, &f);
            return Ok(None);
        }
        next_round(&env);
        let r = Rotation { slot, new, eta: now + c.timelock, by_friends: true };
        env.storage().instance().set(&Key::Rotation, &r);
        RotationProposed { slot, eta: r.eta }.publish(&env);
        Ok(Some(r.eta))
    }
}
