import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Layout = z.enum(['main', 'reference'])

const Saved = z.object({ layout: Layout, chosen: z.boolean(), updated_at: z.nullable(z.string()) })

export type SavedLayout = z.infer<typeof Saved>

export const fetchLayout = () => http.get('/appearance', { schema: Saved })

export const changeLayout = (layout: SavedLayout['layout']) => http.post('/appearance/change', { layout }, { schema: Saved })
