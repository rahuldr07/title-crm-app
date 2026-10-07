import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Health = z.enum(['unchecked', 'ok', 'broken', 'moved', 'login_required', 'slow'])

const Link = z.object({
  id: z.string(),
  county_id: z.string(),
  kind: z.string(),
  url: z.nullable(z.string()),
  last_status: Health,
  status_since_at: z.nullable(z.string()),
  last_checked_at: z.nullable(z.string()),
  last_ms: z.nullable(z.number()),
  last_error: z.nullable(z.string()),
})

const County = z.object({
  id: z.string(),
  state: z.string(),
  name: z.string(),
  fips: z.nullable(z.string()),
  index_start_year: z.nullable(z.number()),
  notes: z.nullable(z.string()),
  links: z.array(Link),
})

const LinkChecks = z.object({
  last_checked_at: z.nullable(z.string()),
})

export type WireCounty = z.infer<typeof County>
export type WireLink = z.infer<typeof Link>
export type WireLinkChecks = z.infer<typeof LinkChecks>

export const fetchCounties = () => http.get('/counties', { schema: z.array(County) })

export const fetchLinkChecks = () => http.get('/link-checks', { schema: LinkChecks })

export const addCounty = (body: { state: string; name: string; index_start_year: number | null }) =>
  http.post('/counties/add', body, { schema: County })

export const changeCounty = (id: string, body: { name: string; index_start_year: number | null }) =>
  http.post(`/counties/${id}/change`, body, { schema: County })

export const removeCounty = (id: string) => http.post(`/counties/${id}/remove`)

export const addLink = (countyId: string, body: { kind: string; url: string }) =>
  http.post(`/counties/${countyId}/links/add`, body, { schema: Link })

export const changeLink = (countyId: string, linkId: string, body: { url: string }) =>
  http.post(`/counties/${countyId}/links/${linkId}/change`, body, { schema: Link })

export const removeLink = (countyId: string, linkId: string) =>
  http.post(`/counties/${countyId}/links/${linkId}/remove`)

export const runLinkCheck = () => http.post('/link-checks/run')
