# Team chat, decided and built (23 and 24 Nov 2026)

The owner's answers of 23 Nov 2026 to the questions in section 14 of
`docs/superpowers/specs/2026-11-23-team-chat-design.md` (C1 to C4) and to the two the plan's review
raised (C5, C6), as built on the `team-chat` branch (migration 0084, not merged).
How each is stored is `backend/ARCHITECTURE.md` section 5, "chat_membership".

| # | Decision |
|---|---|
| C1 | **Nobody reads a conversation they are not in** ("for now"): not the owner, not an admin, not a support session. A second, restrictive policy (`chat_membership`) admits a row only inside a conversation the person is a current member of, and admits nothing while `app.impersonator` is set; every chat permission is blocked in support sessions. `chat.moderate` removes messages only where its holder is a member. Only chat's own jobs (`chat/jobs.py`) opt out of the policy. |
| C2 | **Messages are kept with no time limit** ("for now"). `chat_settings.retention_days` is empty for every company, and the privacy module's retention run skips chat. A data request still covers chat: an access request exports the person's own messages, and an erasure removes them. |
| C3 | **Only people whose role has `chat.groups.create` make groups.** The defaults give it to admin, ops, lead and HR; anyone else sees New group disabled with "You need permission to make groups. Ask <lead> to make one for you." (`chat.no_group_permission`). The owner changes it per role in the role editor. |
| C4 | **Anyone may message anyone in the company**, the owner included. Starting a direct message needs `chat.use` and the other person to have an account; a person who has left reads as read-only (`chat.read_only`). |
| C5 | **The company export leaves chat out.** Every chat table is in `SKIPPED_TABLES` (`tenants/rules.py`), and company-wide jobs run with an empty user, which the policy admits to nothing. |
| C6 | **Someone added to a group sees its earlier messages.** Membership grants the whole history; someone who leaves or is removed loses it, history included. |

Rulings made while building (`.superpowers/sdd/team-chat/progress.md`):

- Chat export bodies go in the unaudited `data_request_attachments` table, never in the audited `data_requests.result`, and are deleted on a later erasure.
- No DELETE grant on conversations or members: leaving sets `left_at`, archiving sets `retired_at`.
- Removing a group's last owner, or the last owner leaving, promotes an heir, so a group always has an owner.
- Lead changes made in the permissions module wait for the nightly room check (`backend/TASKS.md`, Open items).
- Order threads are created only in chat system mode; posting needs `orders.work` reaching the order.
- A removed member keeps reading their own `chat_member_state` row (read pointer, mute and pin), so sync can report the conversation as gone. The policy also lets them insert stray state rows for it, which `gone` absorbs harmlessly.
- Chat goes into an access export only when the request is about the person who filed it (`requested_by_id = subject_account_id`), and only when that person downloads it: `privacy.include_chat` is not queued for a request filed about someone else, and the chat section is built only for the subject. An admin or HR request about someone else exports no chat (C1). Erasure is unchanged: it removes the person's messages whoever files it.
- Re-enabling an account queues `chat.rejoin_company`, which rejoins the person's direct messages in chat system mode for every pair whose other person is active, with the member wakes. Groups are not rejoined; rooms and order threads come back through their own syncs.
