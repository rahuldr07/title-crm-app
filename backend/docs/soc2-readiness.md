# SOC 2 readiness

The target is a SOC 2 Type I report first, then a Type II after an observation window of three to
twelve months. Scope: the Security criteria (the common criteria CC1 to CC9), plus Availability
(A1) and Confidentiality (C1). Processing Integrity and Privacy are optional and left out until a
customer asks. Privacy overlaps with the DPDP work in BE-36.

This file separates what the code already does ("In code") from what the owner must run as a
company ("Process"). Status values: **Done in code**, **Partly** (code covers a piece, a process or
a later task covers the rest), **Owner action** (no code can do it).

## 1. Control mapping

| Criterion | Control | In code | Process | Status | Evidence to collect |
| --- | --- | --- | --- | --- | --- |
| CC1.1 to CC1.5 Control environment | Integrity, oversight, accountability, competence | none | code of conduct, board or owner oversight minutes, org chart, role descriptions, security training record, background checks on staff with production access | Owner action | signed policies, training log, hiring checks |
| CC2.1 to CC2.3 Communication | Internal and external communication of security responsibilities | `backend/docs/incident-response.md` contact tree, security alerts to administrators | publish a security page and a customer contact, onboarding briefing | Partly | published policy, customer notices |
| CC3.1 to CC3.4 Risk assessment | Annual risk register, fraud risk, change risk | `ARCHITECTURE.md` threat decisions, import-linter and catalog tests prevent classes of design error | maintained risk register, annual review, vendor risk review | Owner action | risk register with owners and review dates |
| CC4.1 to CC4.2 Monitoring | Ongoing evaluation, deficiency follow-up | anomaly alerts over the security log (sign-in floods, refusals, mass revocations, new networks, support sessions), nightly sweep, Sentry, job failure logging | review the alerts weekly, track actions to closure, quarterly control self-check | Partly | alert review log, ticket history |
| CC5.1 to CC5.3 Control activities | Controls selected and deployed through policy | tests as enforced policy (comment ban, `ctx.require()` on every service, exports checked, RLS catalog checks) | written policies behind each control | Partly | policy documents, CI history |
| CC6.1 Logical access | Authentication and authorisation | admin-created accounts, Argon2id passwords with a pepper, breached-password screening, per-account sign-in guards and waits, ALTCHA proof of work after repeated failures, passkeys required for admin and platform capabilities, server-side sessions with idle and absolute timeouts, step-up for sensitive actions, capability resolver, company isolation by PostgreSQL row-level security | access request and approval procedure | Done in code | RLS catalog test output, capability list, sign-in policy screen |
| CC6.2 Provisioning | Access granted and removed | invite flow with seat claim, disable account, sign-out of all sessions, role and grant changes need a step-up and are logged | joiner, mover and leaver checklist with a same-day removal target | Partly | leaver tickets, permission change log |
| CC6.3 Role-based access | Least privilege | roles, departments and person grants with deny winning, hard floors no grant lifts, four-eyes on admin second-factor resets | quarterly access review signed by the owner | Partly | `GET /api/permissions` exports, review sign-offs |
| CC6.4 Physical access | Facilities | none | cloud provider's SOC 2 and ISO reports, office access for staff laptops | Owner action | provider reports |
| CC6.5 Disposal | Data disposal | retention and deletion jobs planned in BE-36 and BE-37 | disposal procedure for laptops and exports | Owner action | disposal records |
| CC6.6 Boundary protection | External threats | cross-site request middleware, CSRF token, security headers and CSP, body size limit, request flood limit, per-client sign-in limits, proxy header trust set to the load balancer only | WAF and network rules at the host | Partly | header scan, host firewall export |
| CC6.7 Data in transit and removal | Transmission protected | HTTPS-only cookies (`__Host-` prefix, Secure, HttpOnly, SameSite Strict), outbound calls through one client with address checks | TLS configuration review at the host | Partly | TLS scan |
| CC6.8 Malicious software | Prevent and detect | pinned lockfiles, uv cooldown, actions pinned by SHA, osv-scanner on every lockfile change and weekly, secrets and workflow linting named in the stack | endpoint protection on staff devices | Partly | scan runs, device inventory |
| CC7.1 Detection of vulnerabilities | Configuration and vulnerability monitoring | osv-scanner in CI (`backend/docs/vulnerability-scanning.md`), pgaudit for DDL and role changes planned with BE-11 | six-monthly vulnerability scan, annual external penetration test | Partly | scan reports, pentest report |
| CC7.2 Anomaly monitoring | Monitor for security events | security log for every sign-in, step-up, reveal, permission change and impersonation event, refused-permission logging, anomaly alerts | named on-call who reads alerts | Partly | alert samples and acknowledgements |
| CC7.3 Evaluation of events | Triage | alert text points to the log screen, request ids tie events to errors | triage checklist in the runbook, severity rating | Partly | triage notes |
| CC7.4 Incident response | Respond and contain | admin sign-out, sign-out everywhere, account disable, support access revoke, tenant suspend, secret rotation steps documented | rehearse the runbook yearly, keep the contact tree live | Partly | tabletop minutes, incident tickets |
| CC7.5 Recovery | Recover and learn | point-in-time recovery and restore rehearsals (BE-35) | post-incident reviews | Partly | restore rehearsal log |
| CC8.1 Change management | Authorised, tested, approved changes | migrations checked by pytest-alembic and Squawk, contract diff check for breaking API changes, full test gate in CI, image build, one reviewed commit per change | pull request review requirement, branch protection, release approval | Partly | CI history, branch protection settings |
| CC9.1 Business disruption | Risk mitigation | backups (BE-35), job retries and stalled-job recovery | business continuity plan, insurance | Partly | continuity plan, policy |
| CC9.2 Vendors | Vendor risk | vendors limited to named integrations, Resend, host, Sentry, Have I Been Pwned range API with no personal data sent beyond a hash prefix | vendor register, annual review, DPAs | Owner action | vendor register, reports |
| A1.1 Capacity | Capacity monitoring | job queue stalled detection, health checks | capacity review, alert thresholds at the host | Partly | dashboards |
| A1.2 Environmental and recovery | Backups and recovery | restore rehearsals (BE-35) | recovery time and point objectives agreed | Partly | rehearsal results |
| A1.3 Recovery testing | Test recovery | rehearsal procedure in BE-35 | quarterly rehearsal | Owner action | rehearsal log |
| C1.1 Confidential information | Identified and protected | PII encrypted with per-company Tink keysets, sealed columns never returned by the API, reveal needs a step-up and is logged, impersonation cannot reveal | data classification policy | Partly | key rotation record, reveal log |
| C1.2 Disposal of confidential data | Delete when due | retention and erasure jobs (BE-36), company export and offboarding (BE-37) | contract retention terms | Partly | deletion certificates |

## 2. Controls added by BE-34

| Control | Where | Detail |
| --- | --- | --- |
| Refused-action logging | `core/refusals.py` | every refused `permissions.missing`, passkey-withheld and missing step-up answer is written to the security log in its own transaction, limited to 20 per account per 10 minutes so a flood cannot flood the log |
| Support access | `auth/support.py`, migration 0035 | platform support staff, only with a company admin's time-boxed grant, a written reason, a passkey session and a step-up, up to 60 minutes, a banner flag in `GET /api/auth/me`, every action logged in the security log and the audit log with both identities, permission changes, pay reveal, factor, password and session changes blocked |
| Proof of work | `auth/proofs.py` | ALTCHA v2 protocol with PBKDF2, signed challenges bound to purpose and client, one use, no external calls. Off by default, switched on with `TITLECRM_ALTCHA_ENABLED` |
| Anomaly alerts | `auth/anomalies.py`, `notifications/jobs.py` | cheap queries over `security_events`, run after a watched write and nightly, delivered through `notify` to people holding `audit.view`, deduplicated |
| Dependency scanning | `backend/scripts/scan.sh`, `.github/workflows/security.yml` | osv-scanner 2.6.0 pinned with its checksum, on lockfile changes and weekly |

## 3. Gaps that are not code

These block a clean report and are the owner's to close:

1. Written policies: information security, access control, change management, incident response
   (the runbook covers the procedure), vendor management, data classification and retention,
   business continuity, acceptable use, secure development.
2. Joiner, mover and leaver procedure with evidence of timely removal.
3. A quarterly access review of the production database, host console, source control and
   Title CRM platform staff.
4. Background checks and security training for everyone with production access.
5. A vendor register with each vendor's own assurance report.
6. Annual external penetration test and six-monthly vulnerability scans (see
   `backend/docs/vulnerability-scanning.md`).
7. An annual tabletop of the incident runbook and a quarterly check of the contact tree.
8. Branch protection and mandatory review on the repository.
9. Choosing an auditor and agreeing scope, the observation window and the evidence tool (Vanta,
   Drata or a spreadsheet and shared folder).

## 4. Order of work to a Type I report

1. Freeze scope: the production system, the cloud account, source control, the ticket system.
2. Write the policies in section 3 and get them approved.
3. Turn on the controls that are code but off: set `TITLECRM_ALTCHA_ENABLED=true`, bind the key
   service (BE-11), turn on pgaudit, restore rehearsal (BE-35), retention jobs (BE-36).
4. Run the first vulnerability scan and fix or accept every high finding.
5. Commission the external penetration test, fix findings, keep the retest letter.
6. Run the first access review and the first tabletop, keep the minutes.
7. Choose the auditor, run a readiness assessment, close gaps.
8. Type I audit (a point in time).
9. Start the Type II observation window and collect evidence monthly.
