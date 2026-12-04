---
'cf-knex': patch
---

Security fixes for query bindings, error messages and transactions.

- **TiDB Cloud Serverless: a `?` inside quoted SQL could pull a bound value out of its quotes.** `@tidbcloud/serverless` replaced every `?` in the statement, including one inside a string literal such as `whereRaw("title <> 'why?'")`, so a later `.where('author', value)` was spliced into the wrong position and a crafted value could run as SQL. `cf-knex/tidb` now inlines bindings itself, skipping `?` inside strings, quoted identifiers and comments, and escapes quotes by doubling them so the result is safe whether or not `NO_BACKSLASH_ESCAPES` is set.
- **Connection URLs no longer appear in error messages.** A URL the driver rejects (bad port, malformed percent-encoding, an unsupported libsql parameter) now raises `CfKnexError` with the new code `INVALID_URL`, naming the driver and the reason but not the URL, which can carry a password or an auth token. Messages that used to show a masked URL now name only its scheme.
- **Bound values are no longer included in query error messages.** cf-knex sets Knex.js's `compileSqlOnError` to `false` by default, so a failed query reports its SQL with `?` placeholders. Pass `knex: { compileSqlOnError: true }` to get the values back while debugging.
- **TiDB Cloud Serverless: after a statement escapes its transaction, the transaction stays refused.** Every later statement — including ones already queued by a concurrent `Promise.all` — and `COMMIT` raise `TRANSACTION_ESCAPED` without being sent, until you call `ROLLBACK`. Previously, statements after the escape ran in autocommit and could not be rolled back.
- **Postgres streaming:** if the savepoint a stream opens fails right after its own `BEGIN`, the transaction is now rolled back rather than left open on the pooled connection.
- A missing or unknown `engine` (for example `'tidb'`) now raises `INVALID_ENGINE` with a message naming the valid engines.
