# Third-party code

| Library | Path | Upstream | Pinned commit | Licence |
|---|---|---|---|---|
| mldsa-native (ML-DSA, FIPS 204 final) | `third_party/mldsa-native` (git submodule) | https://github.com/pq-code-package/mldsa-native | `dc29c507bb0d9bae4e6c64b8095dc0518f5c58d2` (`v2.1.0-15-gdc29c50`, Dec 12 2026) | `Apache-2.0 OR ISC OR MIT` for the library (`mldsa/`); we use it under **MIT** |

Why mldsa-native over PQClean `ml-dsa-65/clean`: it has a compile-time `MLD_CONFIG_REDUCE_RAM` option. Upstream's
own numbers (`MLD_TOTAL_ALLOC_*` in `mldsa/mldsa_native.h`) put ML-DSA-65 signing at 11,872 bytes of working
buffers with it, against 68,032 without. It also has a seed-only keygen (`keypair_internal`, FIPS 204 Algorithm 6
from xi) and a FIPS 204 context-string prefix helper.

Only `mldsa/` is built. Files under `test/`, `examples/` and `proofs/` carry their own SPDX lines and are not linked
into anything here.

Fetch after cloning this repo: `git submodule update --init third_party/mldsa-native`.
