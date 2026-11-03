import { Hono } from 'hono'
import { asc, eq } from 'drizzle-orm'
import { withTenant } from '../db/client.js'
import { assignmentRules, departments, products, slaRules, stageBudgets, tenantSettings } from '../db/schema.js'
import { needs, type Ctx } from '../context.js'
import { readEnabled, readSettings } from './validate.js'

export const configRoutes = new Hono<Ctx>()

configRoutes.get('/rules', async (c) => {
  const rows = await withTenant(c.get('tenantId'), (tx) =>
    tx.select().from(assignmentRules).orderBy(asc(assignmentRules.position)),
  )
  return c.json(rows)
})

configRoutes.post('/rules/:id', needs('config'), async (c) => {
  const id = c.req.param('id')
  const read = readEnabled(await c.req.json().catch(() => null))
  if (!read.ok) return c.json({ error: read.error }, 400)

  const result = await withTenant(c.get('tenantId'), async (tx) => {
    const [rule] = await tx.select().from(assignmentRules).where(eq(assignmentRules.id, id)).limit(1)
    if (!rule) return { error: 'Not found' as const }

    if (rule.locked) return { error: `"${rule.name}" cannot be switched off` as const }

    await tx
      .update(assignmentRules)
      .set({ enabled: read.value })
      .where(eq(assignmentRules.id, id))
    return { ok: true as const }
  })

  if ('error' in result) return c.json(result, result.error === 'Not found' ? 404 : 409)
  return c.json(result)
})

configRoutes.get('/sla', async (c) => {
  const rows = await withTenant(c.get('tenantId'), (tx) => tx.select().from(slaRules))
  return c.json(rows)
})

configRoutes.get('/stage-budgets', async (c) => {
  const rows = await withTenant(c.get('tenantId'), (tx) =>
    tx
      .select({
        id: stageBudgets.id,
        productId: stageBudgets.productId,
        product: products.code,
        department: departments.name,
        percent: stageBudgets.percent,
      })
      .from(stageBudgets)
      .innerJoin(departments, eq(departments.id, stageBudgets.departmentId))
      .leftJoin(products, eq(products.id, stageBudgets.productId))
      .orderBy(asc(departments.position)),
  )
  return c.json(rows)
})

configRoutes.get('/settings', async (c) => {
  const tenantId = c.get('tenantId')
  const [row] = await withTenant(tenantId, (tx) =>
    tx.select().from(tenantSettings).where(eq(tenantSettings.tenantId, tenantId)).limit(1),
  )
  return row ? c.json(row) : c.json({ error: 'Not found' }, 404)
})

configRoutes.post('/settings', needs('config'), async (c) => {
  const tenantId = c.get('tenantId')
  const read = readSettings(await c.req.json().catch(() => null))
  if (!read.ok) return c.json({ error: read.error }, 400)

  await withTenant(tenantId, (tx) =>
    tx.update(tenantSettings).set(read.value).where(eq(tenantSettings.tenantId, tenantId)),
  )
  return c.json({ ok: true })
})
