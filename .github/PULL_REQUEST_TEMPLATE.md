## Change and scope

What behavior changes? Which open problem does this address? Include the exact commit reviewed.

## Reproduction

- [ ] Ran `node scripts/verify.cjs` and recorded the Node.js version and operating system.
- [ ] Replayed `node scripts/rehearse.cjs` and checked the counts and expiry.
- [ ] Ran `node scripts/recovery.cjs` and confirmed that old backups could neither restore a choice nor renew permission.
- [ ] Ran `node scripts/interruption.cjs` and checked both daily counts, the original deadline and protected writes.
- [ ] Compared both midnight outcomes with their controls using `node scripts/midnight.cjs`.
- [ ] Added a regression test for the failure this change addresses, or explained why it does not apply.
- [ ] Compared the published trial totals with `python3 -B audit/test_recount.py`.
- [ ] Checked the [review guide](https://github.com/PunkyMonkey/rsi-alignment/blob/main/REVIEW.md) and updated relevant limitations.

## Human review

Get human clearance for the exact material before posting. State the scope and status of independent review, or write **pending**. Keep reviewer identities and sensitive evidence private. In the cleared summary, describe AI assistance, assumptions, untested paths, risks, objections and missing evidence. A passing test run cannot substitute for independent review.

Keep private findings, credentials, registry data and provider secrets out of this public discussion.
