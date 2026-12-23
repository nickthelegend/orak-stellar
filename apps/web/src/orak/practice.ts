// The landing page's practice request: a real Soroban authorization preimage, "25 XLM to Alice" on testnet, whose expiry is
// ledger 1. The Orak decodes and signs it like any other, and no signature over it can ever move money.
// Made by packages/sdk/tools/practice-request.mts. Copyright (c) 2026 Nivesh Gajengi. MIT License.
export const PRACTICE = "AAAACc7gMC1ZhE0yvcqRXIID3USzP7t+3BkFHqN6vt8o7NRyAAAAAAAAAAEAAAABAAAAAAAAAAHXkotywnA8z+r365/0701QSlWouXn8m0UOoshCtNHOYQAAAAh0cmFuc2ZlcgAAAAMAAAASAAAAAdJfuIVJCGA53TI5W6QJxKOI/sA9Vd/Ms6Gm6AT+PZwyAAAAEgAAAAAAAAAA1t2hvzbSIH4G0tQdionClqTtp6jUf+ywYQOATIqtHkUAAAAKAAAAAAAAAAAAAAAADuaygAAAAAA=";
export const PRACTICE_TO = "GDLN3IN7G3JCA7QG2LKB3CUJYKLKJ3NHVDKH73FQMEBYATEKVUPEKNCZ";
/** The same request with one thing changed on its way: the 25 XLM go to the attacker of the recorded demos. */
export const PRACTICE_LIE = "AAAACc7gMC1ZhE0yvcqRXIID3USzP7t+3BkFHqN6vt8o7NRyAAAAAAAAAAEAAAABAAAAAAAAAAHXkotywnA8z+r365/0701QSlWouXn8m0UOoshCtNHOYQAAAAh0cmFuc2ZlcgAAAAMAAAASAAAAAdJfuIVJCGA53TI5W6QJxKOI/sA9Vd/Ms6Gm6AT+PZwyAAAAEgAAAAAAAAAAjldsO4bgiAvBXof6VwUiCREQQIWupsbn+JSTIv8gXrAAAAAKAAAAAAAAAAAAAAAADuaygAAAAAA=";
