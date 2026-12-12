# Open Factory Spec schemas (vendored)

JSON Schema 2020-12 documents from [warpdotdev/open-factory-spec](https://github.com/warpdotdev/open-factory-spec), spec version 0.1, copied byte-for-byte from commit `a2e08ab586c0c962b19a74cec89781c8bd6f88fa`. MIT licensed; see [LICENSE](LICENSE).

`scripts/factory-spec.mjs` validates `factory/` against these files. Do not edit them: Prettier skips this directory so they stay identical to upstream.

To update, copy `schemas/*.schema.json` and `LICENSE` from a newer upstream commit, change the commit above, and run `pnpm check:factory`. A new `schemaVersion` also needs `factory/factory.yaml` and the rules in the script updated.
