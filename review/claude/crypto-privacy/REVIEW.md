# Signing, trust and private storage: review by Claude

Status: complete for the scope below, by an AI reviewer. This is not a human or
professional security review. Revision reviewed: main at `9234c87`, Node
v24.24.0 (OpenSSL 3.5.10), synthetic fixture keys only. No existing file was
changed. No voting rule, threshold, lease rule or activation lock was touched.

**Summary.** I found no way to forge a holder's edit or a council quorum. Two
results matter most. Someone who can write the registry files and also send
requests to the witness can undo one member's withdrawal without any key
(script 04). The public daily totals reveal a member's choice when only that
member changed (script 08). The documents already disclose much of the rest.
All five claims from the other AI's report are confirmed.

Run everything from the repository root with Node.js 24:

    node review/claude/crypto-privacy/repro/run.cjs

Each script prints REPRODUCED and exits 0 only when it sees the described
behaviour. Scripts 14 to 16 test protections that held, so there REPRODUCED
means that every attack was refused. All 17 scripts exited 0. The existing
suite (`node --test tests/*.test.cjs`) passed 125 of 125.

Terms. The *checkpoint* is the small file beside the registry that records the
expected fingerprint. The *witness* is the separate store that must accept each
new version. The *redo journal* holds one unfinished change. A *held edit* is an
interrupted edit kept aside without being counted. *Associated data* is
information that encryption authenticates but does not hide.

## Reproduced with a script

### Integrity and trust

**04. A withdrawal can be undone without the storage key, given file access and
the witness channel.** The checkpoint fingerprint is a plain hash, so anyone can
recompute it, and `respond` in `reference/witness.cjs` does not check who asks.
The script put back member 0's complete old row (revision and sealed value
together). That alone gave "state checkpoint mismatch". Rewriting the checkpoint
too gave "witness mismatch". Advancing the witness as well was accepted, and the
next count was 11 OFF of 20 instead of the correct 10 of 19.
- Affects: holders, and everyone who relies on the count.
- Disclosed: `docs/VERIFICATION.md` lists authenticated transport and independent
  administration as open. It does not say that this needs no key.
- A fix would need: a keyed fingerprint (for example an HMAC under a key derived
  from the storage key), or witness requests signed by the client. Neither helps
  if the attacker also holds that key.

**13 (claim e, confirmed). The witness signing key is unencrypted in its SQLite
file.** The script read it from the `identity` table without a passphrase. The
file mode is 0600, so only the owning account can read it. With the key it
confirmed an old copy of the registry that the genuine witness had refused, and
the count was again 11 of 20.
- Affects: holders, providers and the operator.
- Disclosed: `docs/VERIFICATION.md` says the host can read the witness signing
  keys and lists secure key custody as open. A comment in `reference/witness.cjs`
  calls the key disposable trial material. `docs/RECOVERY.md` says one operator
  controls the keys and the witness. The documents do not say it is unencrypted.
- A fix would need: a key held by a separate party or in signing hardware.
  Encrypting the file only moves the question to the passphrase.

**12 (claim d, confirmed). Revocation of a seat is lost on restart.** After
`revoke('council0')` the seat was refused. A new `trust()` built from the same
roster accepted it again. Also, `revoke('counci10')`, a misspelling, raised no
error and left the real seat active.
- What calls it: only tests, at `tests/provider.test.cjs:64`,
  `tests/coverage.test.cjs:33` and `tests/registry.test.cjs:54` and `:165`. No
  file in `reference/` or `scripts/` calls it. `records.revoke` is a different
  function, which revokes a holder's credential and does persist.
- Affects: the operator and providers.
- Disclosed: `docs/VERIFICATION.md` says key revocations are local to a trust
  instance. The silent misspelling is not mentioned.
- A fix would need: a stored, versioned revocation list and an error for an
  unknown identifier.

**11 (claim c, confirmed). An auditor's mandate is tested only at 00:00 UTC of
the audited day.** A mandate ending one millisecond after midnight was accepted
for the whole day. One that began one millisecond after midnight was refused.
- Affects: labs, providers and anyone who relies on coverage figures.
- A fix would need: a decision on the rule first. The options are a mandate that
  covers the whole day, or a check at a trusted signing time. The report carries
  no signing time today.

**17. The 2046 sunset for council seats depends on a flag in the roster.** Seats
marked `human:true` were refused at 2046-01-01. The same seats marked
`human:false` formed a valid quorum. Nothing ties the flag to the role.
- Affects: the operator and the public. The roster author must be trusted.
- This may be intended, because the architecture foresees automated successors.
- A fix would need: a decision on who may set the flag, and evidence behind it.

**01. A signed credential and edit also work in a second registry.** Both
registries accepted the same two signed messages. The signed bytes name the
trial, purpose, signer, revision and time, but no registry. The edit must arrive
within its window of at most 60 seconds, at a matching revision.
- Affects: holders and issuers, only if more than one registry exists.
- The documents do not claim registry binding.
- A fix would need: a registry identifier in the signed fields. That changes the
  message format and all fixtures.

**02. A lease packet is not tied to one provider store.** Two stores for one
enrollment both renewed from the same packet. After store A expired, a new store
C for the same enrollment got a lease from a fresh valid packet. This gives no
lease without a valid ON quorum, and a confirmed OFF stays in the history.
- Affects: providers and labs. The rule that expiry is final holds per store.
- Disclosed: `docs/VERIFICATION.md` says a hostile host could replace the
  provider's database.
- A fix would need: a store identity, registered outside the host, in the
  signed fields.

**05. A sealed choice is not tied to its registry.** When two registries share a
storage key and a member has the same metadata in both, the first registry's
bytes open in the second and change ON to OFF. The second registry still refused
to run, with "state checkpoint mismatch". Separate keys prevent this, and the
fixtures use separate keys.
- Affects: the operator, only if a key is reused.
- A fix would need: the witness stream identifier in the associated data, or a
  separate key derived for each registry.

### Privacy

**08. Consecutive public totals reveal one member's change.** With 100 members:

| Day | Eligible | Cast | OFF | Largest | What an observer who knows who changed can conclude |
|---|---:|---:|---:|---:|---|
| 1 | 100 | 20 | 11 | 17 | |
| 2 | 100 | 19 | 10 | 17 | Holder 0 withdrew, and had chosen OFF. |
| 3 | 100 | 18 | 10 | 17 | Holder 15 withdrew, and had chosen ON. |
| 4 | 100 | 18 | 11 | 17 | Holder 16 moved from ON to OFF. |

This needs only public records and knowledge that nobody else changed. Pool size
alone does not prevent it. In a small pool that condition is more likely to hold,
and a unanimous count reveals every active choice at once.
- Affects: holders.
- Disclosed: `docs/VERIFICATION.md` says small published counts can reveal
  sensitive information. It gives no example and does not mention subtraction.
- A fix would need: a public decision on minimum group sizes, delayed or batched
  publication, or added noise. Each one affects how exactly others can recheck
  the thresholds.

**07. Row metadata shows who has never chosen.** A renewal raises both `serial`
and `revision`. An edit raises only `revision`. So `revision = serial - 1` means
that the member never edited. With 10 members the script named the six who never
chose. Because the total was 4 OFF of 4, it also named four OFF choices without
the key.
- Affects: holders, towards anyone who can read the file.
- Disclosed: the documents say tags, keys and revisions are visible, but not
  what follows from comparing them with the serial.
- A fix would need: encrypting or separating the counters, or keeping the
  identity table and preference table apart.

**06. Two held edits can reveal a withdrawal without the key.** Each held row
stores `scope` (member and revision) and `intent` (scope and action) as keyed
hashes. Only a withdrawal may conflict with an unresolved held edit. So two rows
with one scope and different intents show that the later one is a withdrawal. The
script saw this after a first ON and after a first OFF.
- Affects: holders whose edit is interrupted twice at the same revision. Linking
  the scope to a person takes other evidence, such as access times.
- Rows stay after resolution. `docs/RECOVERY.md` says so and says that no
  retention period is approved.
- A fix would need: sealing `intent`, or deleting resolved rows.

**09 (claim a, confirmed). The status request reveals the time of the latest
write.** The script searched one day by halving the interval. It found another
member's write to the exact millisecond in 26 calls. This works only if the
caller may choose `now`. A service that used its own clock would close it. The
second part is also true: a withdrawal reported "accepted" one millisecond before
the credential lapsed, "inactive credential" at the lapse and "unknown" after
renewal.
- Affects: holders. The lapsed holder has no later way to confirm a withdrawal.
- `docs/RECOVERY.md` says invalid credentials raise errors and that a later edit
  gives "unknown". It does not name either effect here.
- A fix would need: a service-supplied time, and a decision on whether a lapsed
  holder may ask about their own past revision.

**10 (claim b, confirmed). A held edit stays unresolved after renewal.** An
interrupted withdrawal at revision 1 was followed by a lapse and renewal. All
three actions at revision 1 gave "stale revision". Edits at revisions 2 and 3
succeeded, and `resolvedDay` stayed null. By reading, the only statement that
sets `resolvedDay` needs the current revision, which never goes back.
- Affects: the operator, who sees a row that looks unfinished. The row does not
  block later edits, and by reading it is never counted.
- A fix would need: marking the row as superseded when the revision moves on.

### Encoding

**03. The numbers 0 and -0 give the same signed bytes.** Both pass the field
check, and an edit signed at revision 0 was accepted when presented with -0. The
registry treats them as equal, so I found no harmful effect. The number 0 and the
text "0" gave different signatures.
- Affects: nobody that I could find.
- A fix would need: refusing -0 in `natural`, for tidiness.

## By reading only

- **Nonces.** Each seal uses 12 fresh random bytes. The code has no write counter
  or key rotation. A repeat has a chance of about 1 in 2^33 after 2^32 writes
  under one key, which is far beyond this trial.
- **Storage key.** The registry takes it as a 32-byte argument, keeps a copy in
  memory and clears its own copy on close. Only a keyed identifier derived from
  it goes into the `clock` table, so two registries with one key can be
  recognised as such. The scripts pass the key to editor workers as base64 on
  standard input. I saw no statement in `reference/` that prints it.
- **Same intent.** Two held rows for one member and revision with equal `intent`
  values show that the same choice was retried.
- **Credential revocation.** The issuer signs only the tag and serial, with no
  time. A signed revocation therefore never goes stale while that serial is
  current. Delivering it late still revokes the credential.
- **Identifiers.** No code uses a signature as an identifier. The last-edit
  digest covers the fields only. Key text is used for uniqueness, and
  `decodeHolder` insists on one text form.
- **Distinct field lists.** Fields are only letters, digits, `_`, `-` and whole
  numbers, in one flat list. Apart from -0, JSON then gives different bytes for
  different lists.

## Could not check

- Why low-order public keys (special points for which textbook verification can
  accept a constant signature) are refused. They load, and the roster accepts
  them, but no signature verified on OpenSSL 3.5.10. I did not find the cause, so
  another OpenSSL version may differ. Only eight encodings were tried.
- Whether the key could reach swap space, a crash dump or freed memory.
- Timing differences, disk forensics and what SQLite leaves in free pages.
- Power loss, a real network witness, or several hosts.
- Whether publishing totals this way is legally or ethically acceptable. That
  needs human privacy reviewers.
- The known gap that schema changes fall outside the checkpoint was left alone.

## What held up

- **Replay (14).** A signature moved to another label, holder, revision or
  window failed. So did an acceptance moved to another issuer and a credential
  signature used as a revocation. A status request or credential used as an edit
  failed on its shape before the signature was reached. A replayed credential
  and an old edit after a withdrawal were refused.
- **Lease packets (14).** The next slot, another provider, another history tip,
  OFF signatures used as ON and a wrong label all left the lease withheld. The
  untouched control packet renewed.
- **Quorum (14).** Seven valid signatures plus a repeat, a renamed copy, an
  issuer, an unknown name or an expired seat never reached eight. One key cannot
  hold two seats. One bad signature beside eight good ones refuses the packet,
  which is strict but could let a careless collector block a renewal.
- **Ed25519 (15).** The altered form S + L, other text forms, a key with an extra
  byte and an X25519 key were refused. No low-order key verified any of 2048
  attempts, while a hand-built valid control signature passed.
- **Sealing (16).** An older value, another member's value, a truncated value and
  changed metadata all failed to open. 20,000 seals gave 20,000 nonces. An
  interrupted ON, OFF and WITHDRAW each gave a 138-byte patch, so size did not
  reveal the action. The key was not in the three registry files as raw bytes,
  hexadecimal or base64.
- **File tampering (04).** Without the witness channel, changing the database and
  checkpoint was caught each time.
