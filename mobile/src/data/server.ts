import createClient, { type Middleware } from 'openapi-fetch'
import type { paths } from '@/api/schema'
import { bytesToBase64 } from './pdf'
import { NeedsConfirm } from './problem'
import type { Source } from './source'

export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? ''

let csrf: string | null = null

const client = createClient<paths>({ baseUrl: API_URL, credentials: 'include' })

const withCsrf: Middleware = {
  async onRequest({ request }) {
    if (request.method === 'GET') return request
    if (!csrf) {
      const res = await fetch(`${API_URL}/api/auth/csrf`, { credentials: 'include' })
      if (res.ok) csrf = ((await res.json()) as { token: string }).token
    }
    if (csrf) request.headers.set('x-csrf-token', csrf)
    return request
  },
  async onResponse({ response }) {
    if (response.status === 403) csrf = null
    return response
  },
}

client.use(withCsrf)

function detail(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'detail' in error) {
    const d = (error as { detail: unknown }).detail
    if (typeof d === 'string') return d
    if (d && typeof d === 'object' && 'message' in d && typeof (d as { message: unknown }).message === 'string') return (d as { message: string }).message
  }
  return fallback
}

function fail(error: unknown, fallback: string) {
  const e = new Error(detail(error, fallback)) as Error & { code?: string }
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code: unknown }).code === 'string') e.code = (error as { code: string }).code
  return e
}

function must<T>(r: { data?: T; error?: unknown }, fallback: string): T {
  if (r.error !== undefined || r.data === undefined) throw fail(r.error, fallback)
  return r.data
}

const done = (r: { error?: unknown; response: Response }, fallback: string) => {
  if (r.error !== undefined || !r.response.ok) throw new Error(detail(r.error, fallback))
}

export const server: Source = {
  demo: false,
  async signIn(email, password) {
    const r = await client.POST('/api/auth/sign-in/password', { body: { email, password, remember: true } })
    const out = must(r, 'Email or password is not right.')
    return out.next === 'signed_in' ? { kind: 'signed_in' } : { kind: 'code', methods: out.methods }
  },
  async verify(method, code) {
    const path = method === 'totp' ? '/api/auth/sign-in/totp' : method === 'recovery_code' ? '/api/auth/sign-in/recovery-code' : '/api/auth/sign-in/email-code'
    const r = await client.POST(path, { body: { code } })
    must(r, 'That code is not right.')
  },
  async resendCode() {
    must(await client.POST('/api/auth/sign-in/email-code/resend'), 'The code could not be sent again. Try in a minute.')
  },
  async forgotPassword(email) {
    must(await client.POST('/api/auth/password-reset', { body: { email } }), 'The reset email could not be sent. Try again in a minute.')
  },
  async secondFactors() {
    return must(await client.GET('/api/auth/second-factors'), 'Could not load your sign-in methods.')
  },
  async startAuthenticator() {
    return must(await client.POST('/api/auth/second-factors/totp'), 'Could not start the authenticator setup.')
  },
  async confirmAuthenticator(code) {
    return must(await client.POST('/api/auth/second-factors/totp/confirm', { body: { code } }), 'That code did not match. Try the newest code in the app.')
  },
  async removeAuthenticator() {
    return must(await client.POST('/api/auth/second-factors/totp/remove'), 'Could not remove the authenticator.')
  },
  async newRecoveryCodes() {
    return must(await client.POST('/api/auth/second-factors/recovery-codes'), 'Could not make new recovery codes.').recovery_codes
  },
  async stepUp(kind, value) {
    const r = kind === 'password' ? await client.POST('/api/auth/step-up/password', { body: { password: value } }) : kind === 'totp' ? await client.POST('/api/auth/step-up/totp', { body: { code: value } }) : await client.POST('/api/auth/step-up/recovery-code', { body: { code: value } })
    done(r, kind === 'password' ? 'That password is not right.' : 'That code is not right.')
  },
  async me() {
    const r = await client.GET('/api/auth/me')
    if (r.response.status === 401) return null
    return must(r, 'Could not load your account.')
  },
  async signOut() {
    await client.POST('/api/auth/sign-out')
    csrf = null
  },
  async orders(q) {
    const r = await client.GET('/api/orders/list', { params: { query: { view: q.view, q: q.q || undefined, stage: q.stage, counts: true, limit: 100 } } })
    return must(r, 'Could not load orders.')
  },
  async order(id) {
    const r = await client.GET('/api/orders/{order_id}', { params: { path: { order_id: id } } })
    return must(r, 'Could not load this order.')
  },
  async start(order, stage) {
    const r = await client.POST('/api/orders/{order_id}/stages/{stage}/start', { params: { path: { order_id: order.id, stage } } })
    done(r, 'Could not start this stage.')
  },
  async move(order, input) {
    const r = await client.POST('/api/orders/{order_id}/move', {
      params: { path: { order_id: order.id } },
      body: {
        expected_status: order.status,
        lock_version: order.lock_version,
        to: input.to,
        reason: input.reason ?? null,
        note: input.note ?? null,
        delivery_method: input.delivery ?? null,
        waiting_on: input.waitingOn ?? null,
        rating: input.score ? { score: input.score, note: input.note ?? null } : null,
      },
    })
    done(r, 'Could not move this order.')
  },
  async pause(order, stage) {
    const r = await client.POST('/api/orders/{order_id}/stages/{stage}/pause', { params: { path: { order_id: order.id, stage } } })
    done(r, 'Could not pause this stage.')
  },
  async removeNote(order, noteId) {
    const r = await client.POST('/api/orders/{order_id}/notes/{note_id}/remove', { params: { path: { order_id: order.id, note_id: noteId } } })
    done(r, 'Could not remove the note.')
  },
  async addCost(order, cost) {
    const r = await client.POST('/api/orders/{order_id}/costs/add', { params: { path: { order_id: order.id } }, body: cost })
    done(r, 'Could not save the charge.')
  },
  async addNote(order, body) {
    const r = await client.POST('/api/orders/{order_id}/notes/add', { params: { path: { order_id: order.id } }, body: { body, visibility: 'internal' } })
    done(r, 'Could not save the note.')
  },
  async today() {
    return must(await client.GET('/api/attendance/today'), 'Could not load today.')
  },
  async punch(p) {
    const r = await client.POST('/api/attendance/punch', {
      body: { direction: p.direction, location: p.location, location_consent: p.latitude !== undefined, latitude: p.latitude ?? null, longitude: p.longitude ?? null, accuracy_metres: p.accuracy ?? null },
    })
    done(r, 'Could not record the punch.')
  },
  async balances() {
    return must(await client.GET('/api/leave/balances'), 'Could not load leave.')
  },
  async payslips() {
    return must(await client.GET('/api/payslips'), 'Could not load payslips.')
  },
  async dashboard() {
    return must(await client.GET('/api/dashboard'), 'Could not load the overview.')
  },
  async notifications() {
    return must(await client.GET('/api/notifications', { params: { query: { limit: 50 } } }), 'Could not load notifications.')
  },
  async roles() {
    const r = await client.GET('/api/permissions/roles')
    return r.data ?? []
  },
  async staff() {
    return must(await client.GET('/api/staff', { params: { query: { limit: 200 } } }), 'Could not load people.')
  },
  async departments() {
    return must(await client.GET('/api/departments'), 'Could not load departments.')
  },
  async staffMember(id) {
    return must(await client.GET('/api/staff/{staff_id}', { params: { path: { staff_id: id } } }), 'Could not load this person.')
  },
  async staffHistory(id) {
    return must(await client.GET('/api/staff/{staff_id}/history', { params: { path: { staff_id: id }, query: { limit: 100 } } }), 'Could not load their history.')
  },
  async days(range, staffId) {
    return must(await client.GET('/api/attendance/days', { params: { query: { first: range.first, last: range.last, staff_member_id: staffId ?? null } } }), 'Could not load attendance.')
  },
  async punches(range, staffId) {
    return must(await client.GET('/api/attendance/punches', { params: { query: { first: range.first, last: range.last, staff_member_id: staffId ?? null } } }), 'Could not load punches.')
  },
  async signIns(accountId) {
    const r = await client.GET('/api/auth/security-events', { params: { query: { account_id: accountId ?? null, kind: 'session', limit: 100 } } })
    return must(r, 'Could not load sign-ins.').events
  },
  async quality(range, personId) {
    return must(await client.GET('/api/quality/people', { params: { query: { since: range.first, until: range.last, person_id: personId ?? null } } }), 'Could not load quality.')
  },
  async timeWorked(range, personId) {
    return must(await client.GET('/api/orders/time-worked', { params: { query: { since: range.first, until: range.last, person_id: personId ?? null } } }), 'Could not load time worked.')
  },
  async capacity() {
    return must(await client.GET('/api/assignment/capacity'), 'Could not load the team.')
  },
  async desk(departmentId) {
    return must(await client.GET('/api/orders/desk', { params: { query: departmentId ? { department_id: departmentId } : {} } }), 'Could not load who is working on what.')
  },
  async loadToday() {
    const cap = must(await client.GET('/api/assignment/capacity'), 'Could not load today’s load.')
    return cap.people.map((p) => ({ id: p.staff_member_id, name: p.name, dept: p.departments[0] ?? 'No department', carried: 0, given: p.load, load: p.load, target: p.target, away: p.away ? 'on leave' : p.available ? null : 'not in yet' }))
  },
  async waiting() {
    return must(await client.GET('/api/assignment/waiting'), 'Could not load the orders waiting to be given out.')
  },
  async giveOutPreview(ids) {
    return must(await client.POST('/api/assignment/give-out/preview', { body: { order_ids: ids } }), 'Could not work out who would get each order.')
  },
  async giveOut(ids) {
    return must(await client.POST('/api/assignment/give-out', { body: { order_ids: ids } }), 'Could not give the orders out.')
  },
  async given(day) {
    return must(await client.GET('/api/assignment/given', { params: { query: day ? { day } : {} } }), 'Could not load who was given what.')
  },
  async exceptions() {
    return must(await client.GET('/api/assignment/exceptions'), 'Could not load the work nobody has.')
  },
  async assign(orderId, stage, input) {
    const r = await client.POST('/api/orders/{order_id}/stages/{stage}/assign', { params: { path: { order_id: orderId, stage } }, body: input })
    if (r.error !== undefined && r.error && typeof r.error === 'object' && 'confirm' in r.error && Array.isArray(r.error.confirm) && r.error.confirm.length) {
      throw new NeedsConfirm(detail(r.error, 'Please check this before assigning.'), r.error.confirm as string[])
    }
    done(r, 'Could not assign this order.')
  },
  async replaceToday() {
    return must(await client.POST('/api/assignment/replace'), 'Could not give out today\'s work again.')
  },
  async intakeAddress() {
    return must(await client.GET('/api/intake/address'), 'Could not load the intake address.')
  },
  async intakeNames() {
    const [cl, pr, co] = await Promise.allSettled([client.GET('/api/clients'), client.GET('/api/products'), client.GET('/api/counties')])
    const map = <T,>(x: PromiseSettledResult<{ data?: T[] }>, f: (v: T) => [string, string]) => Object.fromEntries(x.status === 'fulfilled' ? (x.value.data ?? []).map(f) : [])
    return {
      clients: map(cl, (c) => [c.id, c.name]),
      products: map(pr, (p) => [p.id, p.name]),
      counties: map(co, (c) => [c.id, `${c.name}, ${c.state}`]),
    }
  },
  async drafts(status) {
    const all = must(await client.GET('/api/intake/drafts', { params: { query: { limit: 100, status: status === 'waiting' ? null : status } } }), 'Could not load the inbox.')
    return status === 'waiting' ? all.filter((d) => d.status === 'ready' || d.status === 'needs_review') : all
  },
  async draftCount() {
    return must(await client.GET('/api/intake/drafts/count'), 'Could not count the inbox.').count
  },
  async draft(id) {
    return must(await client.GET('/api/intake/drafts/{draft_id}', { params: { path: { draft_id: id } } }), 'Could not load this email.')
  },
  async changeDraft(id, change) {
    done(await client.POST('/api/intake/drafts/{draft_id}/change', { params: { path: { draft_id: id } }, body: change }), 'Could not save this change.')
  },
  async createFromDraft(id, confirmDuplicate) {
    const r = await client.POST('/api/intake/drafts/{draft_id}/create-order', { params: { path: { draft_id: id } }, body: { confirm_duplicate: confirmDuplicate } })
    const o = must(r, 'Could not create the order.')
    return { id: o.id, number: o.number }
  },
  async applyDraft(id, expectedStatus, lockVersion) {
    done(await client.POST('/api/intake/drafts/{draft_id}/apply-to-order', { params: { path: { draft_id: id } }, body: { expected_status: expectedStatus, lock_version: lockVersion } }), 'Could not update the order.')
  },
  async dismissDraft(id, reason) {
    done(await client.POST('/api/intake/drafts/{draft_id}/dismiss', { params: { path: { draft_id: id } }, body: { reason } }), 'Could not dismiss this email.')
  },
  async reopenDraft(id) {
    done(await client.POST('/api/intake/drafts/{draft_id}/reopen', { params: { path: { draft_id: id } } }), 'Could not bring this email back.')
  },
  async orderFiles(orderId) {
    const r = await client.GET('/api/intake/orders/{order_id}/documents', { params: { path: { order_id: orderId } } })
    if (r.response.status === 404) return []
    const docs = must(r, 'Could not load the files on this order.')
    return docs.messages.flatMap((m) => m.files.filter((f) => f.content_type === 'application/pdf' || f.filename.toLowerCase().endsWith('.pdf')))
  },
  async fileData(fileId) {
    const res = await fetch(`${API_URL}/api/intake/attachments/${encodeURIComponent(fileId)}`, { credentials: 'include' })
    if (!res.ok) throw new Error('Could not open this file.')
    return bytesToBase64(new Uint8Array(await res.arrayBuffer()))
  },
  async leaveRequests(pending) {
    return must(await client.GET('/api/leave/requests', { params: { query: { pending, limit: 100 } } }), 'Could not load leave requests.')
  },
  async corrections(pending) {
    return must(await client.GET('/api/attendance/corrections', { params: { query: { pending, limit: 100 } } }), 'Could not load corrections.')
  },
  async overtime(pending) {
    return must(await client.GET('/api/attendance/overtime', { params: { query: { pending, limit: 100 } } }), 'Could not load overtime.')
  },
  async decideLeave(id, decision, note) {
    done(await client.POST('/api/leave/requests/{request_id}/decide', { params: { path: { request_id: id } }, body: { decision, note } }), 'Could not save the decision.')
  },
  async decideCorrection(id, decision, note) {
    done(await client.POST('/api/attendance/corrections/{correction_id}/decide', { params: { path: { correction_id: id } }, body: { decision, note } }), 'Could not save the decision.')
  },
  async decideOvertime(id, decision, note) {
    done(await client.POST('/api/attendance/overtime/{claim_id}/decide', { params: { path: { claim_id: id } }, body: { decision, note } }), 'Could not save the decision.')
  },
  async counties() {
    return must(await client.GET('/api/counties'), 'Could not load counties.')
  },
  async clients() {
    return must(await client.GET('/api/clients'), 'Could not load clients.')
  },
  async glance(clientId) {
    return must(await client.GET('/api/invoices/glance', { params: { query: { client_id: clientId ?? null } } }), 'Could not load billing.')
  },
  async ageing() {
    return must(await client.GET('/api/invoices/ageing'), 'Could not load what is owed.')
  },
  async invoices(status, clientId) {
    return must(await client.GET('/api/invoices/list', { params: { query: { status: status ?? null, client_id: clientId ?? null } } }), 'Could not load invoices.')
  },
  async payrollRuns() {
    return must(await client.GET('/api/payroll/runs'), 'Could not load payroll.')
  },
  async payrollCost(runId) {
    return must(await client.GET('/api/payroll/runs/{run_id}/cost', { params: { path: { run_id: runId } } }), 'Could not load the payroll cost.')
  },
  async openings() {
    return must(await client.GET('/api/recruitment/openings', { params: { query: { limit: 100 } } }), 'Could not load openings.')
  },
  async candidates() {
    return must(await client.GET('/api/recruitment/candidates', { params: { query: { limit: 200 } } }), 'Could not load candidates.')
  },
  async advanceCandidate(id) {
    done(await client.POST('/api/recruitment/candidates/{candidate_id}/advance', { params: { path: { candidate_id: id } } }), 'Could not move the candidate on.')
  },
  async rejectCandidate(id, reason) {
    done(await client.POST('/api/recruitment/candidates/{candidate_id}/reject', { params: { path: { candidate_id: id } }, body: { reason } }), 'Could not reject the candidate.')
  },
  async pettyBoxes() {
    return must(await client.GET('/api/petty-cash/boxes'), 'Could not load petty cash.')
  },
  async recordPetty(boxId, input) {
    return must(await client.POST('/api/petty-cash/boxes/{box_id}/entries/add', { params: { path: { box_id: boxId } }, body: input }), 'Could not save the entry.')
  },
  async search(q) {
    return must(await client.GET('/api/search', { params: { query: { q } } }), 'Could not search.')
  },
  async pettyLedger(boxId) {
    return must(await client.GET('/api/petty-cash/boxes/{box_id}/ledger', { params: { path: { box_id: boxId }, query: { limit: 100 } } }), 'Could not load the cash book.')
  },
  async report(kind, range) {
    return must(await client.GET('/api/reports/{kind}', { params: { path: { kind }, query: { since: range.first, until: range.last } } }), 'Could not run the report.')
  },
  async readNotification(id) {
    if (id) done(await client.POST('/api/notifications/{notification_id}/read', { params: { path: { notification_id: id } } }), 'Could not mark it read.')
    else done(await client.POST('/api/notifications/read-all'), 'Could not mark them read.')
  },
  async conversations() {
    return must(await client.GET('/api/chat/conversations'), 'Could not load your conversations.')
  },
  async conversation(id) {
    return must(await client.GET('/api/chat/conversations/{conversation_id}', { params: { path: { conversation_id: id } } }), 'Could not open this conversation.')
  },
  async messages(id, beforeSeq) {
    return must(await client.GET('/api/chat/conversations/{conversation_id}/messages', { params: { path: { conversation_id: id }, query: { before_seq: beforeSeq ?? null, limit: 50 } } }), 'Could not load the messages.')
  },
  async send(id, body, clientId, replyToSeq) {
    return must(await client.POST('/api/chat/conversations/{conversation_id}/messages/add', { params: { path: { conversation_id: id } }, body: { body, client_id: clientId, reply_to_seq: replyToSeq ?? null } }), 'Could not send the message.')
  },
  async editMessage(messageId, body) {
    return must(await client.POST('/api/chat/messages/{message_id}/change', { params: { path: { message_id: messageId } }, body: { body } }), 'Could not edit the message.')
  },
  async removeMessage(messageId) {
    return must(await client.POST('/api/chat/messages/{message_id}/remove', { params: { path: { message_id: messageId } } }), 'Could not remove the message.')
  },
  async react(messageId, emoji, on) {
    const path = { params: { path: { message_id: messageId } }, body: { emoji } }
    return on ? must(await client.POST('/api/chat/messages/{message_id}/reactions/add', path), 'Could not add the reaction.') : must(await client.POST('/api/chat/messages/{message_id}/reactions/remove', path), 'Could not take the reaction off.')
  },
  async saveToNote(messageId, orderId) {
    done(await client.POST('/api/chat/messages/{message_id}/save-to-note', { params: { path: { message_id: messageId } }, body: { order_id: orderId } }), 'Could not save it to the order notes.')
  },
  async readTo(id, seq) {
    done(await client.POST('/api/chat/conversations/{conversation_id}/read', { params: { path: { conversation_id: id } }, body: { seq } }), 'Could not mark it read.')
  },
  async seen(id, seq) {
    return must(await client.GET('/api/chat/conversations/{conversation_id}/seen', { params: { path: { conversation_id: id }, query: { seq } } }), 'Could not load who has seen it.')
  },
  async members(id) {
    return must(await client.GET('/api/chat/conversations/{conversation_id}/members', { params: { path: { conversation_id: id }, query: { limit: 200 } } }), 'Could not load the members.').people
  },
  async chatPeople() {
    return must(await client.GET('/api/chat/people', { params: { query: { limit: 200 } } }), 'Could not load people.').people
  },
  async presence(ids) {
    return must(await client.GET('/api/chat/presence', { params: { query: { ids } } }), 'Could not load who is in.')
  },
  async chatUnread() {
    return must(await client.GET('/api/chat/unread'), 'Could not load unread messages.')
  },
  async openDirect(accountId) {
    return must(await client.POST('/api/chat/directs/open', { body: { account_id: accountId } }), 'Could not start the conversation.')
  },
  async newGroup(title, memberIds) {
    return must(await client.POST('/api/chat/groups/add', { body: { title, member_ids: memberIds, who_adds: 'owners' } }), 'Could not create the group.')
  },
  async mute(id, duration) {
    done(await client.POST('/api/chat/conversations/{conversation_id}/mute', { params: { path: { conversation_id: id } }, body: { duration } }), 'Could not change notifications.')
  },
  async pin(id, on) {
    done(await client.POST('/api/chat/conversations/{conversation_id}/pin', { params: { path: { conversation_id: id } }, body: { on } }), 'Could not pin it.')
  },
  async hide(id, on) {
    done(await client.POST('/api/chat/conversations/{conversation_id}/hide', { params: { path: { conversation_id: id } }, body: { on } }), 'Could not hide it.')
  },
  async leave(id) {
    done(await client.POST('/api/chat/conversations/{conversation_id}/leave', { params: { path: { conversation_id: id } } }), 'Could not leave the group.')
  },
  async orderThread(orderId) {
    return must(await client.GET('/api/chat/orders/{order_id}/thread', { params: { path: { order_id: orderId } } }), 'Could not load the order chat.')
  },
  async openOrderThread(orderId) {
    return must(await client.POST('/api/chat/orders/{order_id}/thread/open', { params: { path: { order_id: orderId } } }), 'Could not open the order chat.')
  },
}
