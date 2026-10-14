# Incident response runbook

Applies to any suspected or confirmed security incident in Title CRM: unauthorised access, data
exposure, loss of a device or credential, malware, abuse of support access, or an outage caused by
an attack. This file is a runbook, not legal advice. Every legal deadline below is marked
"confirm with counsel" until the owner's counsel has signed it off for the contracts in force.

## 1. Roles and contact tree

Fill these in before go-live and re-check every quarter. A role with no name is an open risk.

| Role | Who | Reach them | Backup |
| --- | --- | --- | --- |
| Incident commander (decides, owns the clock) | `<name>` | `<phone>`, `<email>` | `<name>` |
| Technical lead (contains and investigates) | `<on-call engineer>` | `<phone>` | `<name>` |
| Communications lead (customers, regulators) | `<name>` | `<phone>` | `<name>` |
| Legal counsel (deadlines, notices) | `<firm and partner>` | `<phone>`, `<email>` | `<name>` |
| CERT-In point of contact (named to CERT-In) | `<name>` | `<phone>`, `<email>` | `<name>` |
| Data protection contact (DPDP grievance officer) | `<name>` | `<email>` | `<name>` |
| Hosting provider support | `<provider>` | `<support URL and phone>` | account manager |
| Cyber insurer | `<insurer>` | `<claims line>` | broker |

Escalation: whoever notices pages the technical lead. The technical lead pages the incident
commander for anything rated high or critical, or when personal data may be involved. The incident
commander starts the timeline worksheet (section 9) and starts the legal clock.

## 2. Severity

| Level | Meaning | Examples | Response |
| --- | --- | --- | --- |
| Critical | Confirmed exposure of personal or payroll data, or an attacker with working access | a signed-in attacker, a leaked database dump, a stolen master key | page everyone now, all clocks start |
| High | Likely compromise, not yet confirmed | an account takeover alert on an admin, a support session nobody can explain | commander and technical lead within 30 minutes |
| Medium | Attack attempts that failed or are contained | a sign-in flood that the throttles stopped, a leaked non-production secret | next business day, record and review |
| Low | Noise and hygiene | a scanner finding with no exposure | handle through normal work |

When unsure, rate one level higher and lower it after triage.

## 3. Detection: what raises an alert

The product writes the security log (`security_events`, append-only, kept at least 13 months) and
turns patterns in it into notifications. Sources, in the order a responder should read them:

1. **Security alerts to administrators.** People holding `audit.view` receive an in-app
   notification and an email of kind `security_alert` for: repeated failed sign-ins for one person
   from several networks, many refused actions by one person (`permission.refused`), many sessions
   ended at once, a sign-in from a network block not seen for that person in 90 days, and every
   support (impersonation) session. A check runs after any watched write and again nightly at
   02:30 in the company's staff zone.
2. **The security log screen** (`GET /api/auth/security-events`, `audit.view`). Useful kinds:
   `sign_in.failed`, `sign_in.throttled`, `password.disabled`, `permission.refused`,
   `step_up.required`, `session.issued`, `session.revoked`, `sessions.revoked_by_admin`,
   `sessions.revoked_all`, `permissions.changed`, `staff.pay_revealed`, `impersonation.started`,
   `impersonation.action`, `impersonation.blocked`, `impersonation.ended`, `support_access.granted`,
   `support_access.revoked`, `account.disabled`, `second_factor_reset.failed`.
3. **The audit log** (`GET /api/audit/entries`, `audit.view`): what changed, by whom. Rows written
   during a support session carry `impersonator_id` beside `actor_id`.
4. **Sentry** (errors and traces) and the host's log sink (load balancer, pgaudit for DDL and role
   changes).
5. **Reports** from customers, staff or researchers. Treat every report as a detection.

## 4. Triage checklist

Do these in order and write each answer on the timeline worksheet.

1. Record the time you first noticed (T0). The CERT-In clock starts when you notice.
2. What happened and which company or companies? The platform and each company have separate logs.
3. Is an attacker still active? Look for live sessions (`GET /api/auth/accounts/{id}/sessions`).
4. What data could be reached? Payroll and pay identity (PAN, UAN, bank account) are the most
   sensitive. Check for `staff.pay_revealed` events and audit rows for `staff_pay_details`.
5. Was the entry point a person (phishing, reused password), a system (a vulnerability), or the
   support channel (an impersonation session)?
6. Rate the severity and tell the incident commander.

## 5. Containment

Contain first, investigate second, but never destroy evidence (section 7).

| Need | Action |
| --- | --- |
| Cut one person's access now | admin signs them out everywhere: `POST /api/auth/accounts/{id}/sign-out` (`auth.sessions.revoke`, no step-up so it works fast) |
| Lock one person out for good | disable the account from the people screen (BE-13) |
| A person's own device is lost | they use sign-out-everywhere (`POST /api/auth/sign-out-everywhere`) and reset factors |
| Stop an unexplained support session | the company admin revokes support access: `POST /api/auth/support-access/revoke` (`auth.support_access.manage`, needs a passkey session and step-up). The support session itself ends with `POST /api/auth/impersonation/end` |
| Suspend a whole company | platform owner console: suspend the tenant (BE-32). Sessions of a suspended company stop resolving |
| Block a source address or abuse pattern | load balancer or WAF rule at the host. The API's own throttles are per process and are not a containment tool |
| Force proof of work on sign-in and reset | set `TITLECRM_ALTCHA_ENABLED=true` and `TITLECRM_ALTCHA_AFTER_FAILURES=0`, then restart the API |
| Session or cross-site secret may be known | rotate `TITLECRM_SESSION_SECRET` (signs the cross-site token, invalidates ALTCHA challenges). Sessions stay valid, the front end fetches a new token |
| Password pepper may be known | rotate `TITLECRM_PASSWORD_PEPPER` using the `p1$` versioning in the hash prefix, and force password resets for affected accounts |
| Encryption keys may be known | rotate the master keyset (`TITLECRM_MASTER_KEYSET` until BE-11 binds the host key service), re-seal company keys, then reveal-test one pay record |
| A staff member is the suspect | disable their account and revoke their sessions first, preserve their logs, involve counsel before any confrontation |

Platform staff accounts follow the same rules and hold passkey-only access. A suspected platform
staff compromise is rated critical because that account can start support sessions in any company
that granted access.

## 6. Eradication and recovery

1. Remove the cause: patch, rotate, remove the account or integration.
2. Reset credentials of everyone whose account could have been read: password reset links end every
   session; for factor loss use the admin second-factor reset or recovery flows.
3. Redeploy from a known good image. Do not patch a running host in place.
4. Restore data from a point-in-time backup only if data was changed or destroyed. Restores are
   rehearsed quarterly (BE-35).
5. Raise the monitoring around the incident for 30 days: keep ALTCHA at zero allowance for a week,
   watch the security log daily.
6. Close with the review in section 10.

## 7. Evidence handling

The aim is a record a regulator, insurer or court can rely on.

- **Record who touched what and when.** Keep a chain-of-custody table: item, source, who
  collected, when, hash, where stored.
- **Do not modify originals.** Export copies and work on copies. The security log is append-only
  for the application role and the audit log is append-only too, so a database export is the
  evidence, not a screenshot.
- **What to export at once:** `security_events` and `audit_log` rows for the affected companies and
  accounts for at least the 30 days before T0, the `account_sessions` rows involved, the
  `procrastinate_jobs` rows for the window, Sentry events, load balancer and WAF logs, pgaudit
  output, and the host's control plane audit trail.
- **Hash every export** with SHA-256 and store the hash in a second place. Store exports in the
  write-once log bucket at the host (BE-11), access limited to the incident team.
- **Keep volatile state:** if a host is suspected, snapshot the disk before it is replaced.
- **Retention:** keep incident evidence for the longest of the legal hold, the insurer's
  requirement, and seven years. Logs are kept at least one year in any case (CERT-In asks for 180
  days within India, DPDP asks for a year).
- **Personal data in evidence** stays inside the incident folder and is not pasted into chat,
  tickets or email.

## 8. Notification deadlines

Start the clock at T0 (noticing) unless a row says otherwise. The commander decides, with counsel,
who must be told. When a row says "confirm with counsel", do not rely on this file.

| Who | Trigger | Deadline | Notes |
| --- | --- | --- | --- |
| **CERT-In** (India) | any reportable cyber incident under the directions of 28 April 2022 issued under section 70B(6) of the IT Act, including unauthorised access to systems or data, data breach, data leak, attacks on servers and applications | **within 6 hours** of noticing | report to `incident@cert-in.org.in` in the prescribed form, give the point of contact named in the contact tree. Keep ICT logs for 180 days within India. Confirm with counsel which categories apply |
| **Data Protection Board of India** and affected data principals | a personal data breach under the Digital Personal Data Protection Act, 2023 and the DPDP Rules, 2025 | intimate the Board and each affected person without delay, then give the Board a detailed report within **72 hours** | the breach obligations commence in phases. The owner records the in-force date (the project plan assumes 13 May 2027) and confirms it with counsel. Each affected person is told what happened, the likely consequences, what was done and what they can do |
| **Customers** (the company that owns the data) | their data was affected | as the contract says, and no later than the regulators | Title CRM is the processor for its customers' staff data, so customers decide whether to notify their own people. Tell the customer contact quickly and in writing |
| **US state attorneys general and residents** | personal information of residents of a US state, for example clients' customers | varies by state, commonly 30 to 60 days after discovery, some states set shorter limits and thresholds for regulator notice | confirm with counsel which states apply. This usually runs through the client's contract |
| **NYDFS** (23 NYCRR 500) | a covered client under New York financial services regulation | 72 hours | passes through the client contract. Confirm with counsel |
| **NAIC model law states** (insurance) | insurance licensees | typically 72 hours to the regulator | passes through the client contract. Confirm with counsel |
| **FTC Safeguards Rule** | a covered financial institution client, breach of unencrypted customer information of 500 or more people | 30 days after discovery | passes through the client contract. Confirm with counsel |
| **Law enforcement** | criminal activity, extortion | as soon as counsel agrees | do not pay or negotiate before counsel and the insurer are involved |
| **Insurer** | any incident that might become a claim | as the policy says (often immediately) | late notice can void cover |

If the notification obligation is unclear, assume it applies and take counsel's advice before the
earliest deadline passes. Missing a regulator deadline is worse than reporting something that turns
out not to be reportable.

### Decision table

| Question | If yes | If no or unsure |
| --- | --- | --- |
| Is it a cyber incident touching our systems? | start the 6 hour CERT-In clock | log it, review again in 24 hours |
| Could personal data have been read, copied or changed? | start the DPDP and customer clocks | record why not |
| Does the data belong to a customer with a contract clause? | follow the clause deadline | follow the statute |
| Does it include US residents or US financial clients? | involve counsel for state and sector rules | note that no US data was in scope |
| Is there ransom or extortion? | insurer and counsel before any reply | n/a |

## 9. Timeline worksheet

Copy this table into the incident folder and fill it in as you go. Use UTC and Asia/Kolkata.

| Event | Time (UTC) | Time (IST) | Who | Notes |
| --- | --- | --- | --- | --- |
| T0 first noticed | | | | |
| Incident commander paged | | | | |
| Severity set | | | | |
| Containment started | | | | |
| T0 + 1 hour check: CERT-In report drafted | | | | |
| T0 + 6 hours: CERT-In report sent (deadline) | | | | |
| Customers told | | | | |
| Counsel engaged | | | | |
| T0 + 72 hours: DPDP detailed report to the Board (deadline, confirm) | | | | |
| Insurer notified | | | | |
| Contained | | | | |
| Eradicated | | | | |
| Recovered | | | | |
| Review held | | | | |

## 10. Communication templates

Keep these short, factual and free of speculation. Counsel reviews anything sent outside.

**Internal page.** "Possible security incident at `<time>`. Systems: `<what>`. Severity: `<level>`.
Incident commander: `<name>`. Join `<bridge or channel>`. Do not discuss outside this group."

**Customer notice.** "On `<date>` we detected `<what happened>` affecting `<systems>`. We believe
`<data types>` of `<number or group>` may have been involved. We have `<contained, rotated,
reset>`. You should `<action>`. We will update you by `<time>`. Contact `<name and phone>`."

**Regulator holding statement.** "We are investigating an incident detected on `<date>`. We will
file the required report by `<deadline>`. Contact `<name>`."

**Affected person notice (DPDP).** What happened, which of their data, the likely consequences,
what we did, what they can do, who to contact.

## 11. Post-incident review

Within five working days of closing, hold a blameless review and record:

1. A timeline from the first sign to closure.
2. Root cause and contributing causes.
3. What detected it, and how long detection took (add a rule to the anomaly alerts if a pattern
   was missed).
4. What worked and what did not in containment and notification.
5. Actions with an owner and a date, tracked to completion.
6. Whether the contact tree, this runbook or the SOC 2 control mapping need changes.

## 12. Practice

- **Tabletop exercise once a year**, and after any change of owner or counsel. Use a realistic
  scenario: a support account compromised, a database dump found online, a payroll export sent to
  the wrong company.
- **Check the contact tree every quarter.** Call the numbers.
- **Test the 6 hour path** once: draft a CERT-In report from a fictional incident and time it.
- **Keep the CERT-In point of contact current** with CERT-In whenever the person changes.
