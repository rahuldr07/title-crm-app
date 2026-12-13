import { router } from 'expo-router'
import { View } from 'react-native'
import Reanimated, { FadeIn } from 'react-native-reanimated'
import { useOrderFiles } from '@/data/hooks'
import { radius, space, useTheme } from '@/theme'
import { feel } from './haptics'
import { size } from './intake'
import { Card, Icon, Press, SectionHeader, Text } from './kit'

type Openable = { id: string; filename: string; size: number; page_count?: number | null; role?: string | null }

export const isPdf = (f: { filename: string; content_type?: string }) => f.content_type === 'application/pdf' || f.filename.toLowerCase().endsWith('.pdf')

export const openFile = (f: { id: string; filename: string }) => {
  feel('press')
  router.push({ pathname: '/pdf', params: { id: f.id, name: f.filename } })
}

const ROLE: Record<string, string> = { form: 'Order form', other: 'Supporting file', file: 'File' }

export function FileRow({ file, last }: { file: Openable; last?: boolean }) {
  const { c } = useTheme()
  const role = file.role ? ROLE[file.role] : null
  const facts = [role && !file.filename.toLowerCase().startsWith(role.toLowerCase()) ? role : null, file.page_count ? `${file.page_count} ${file.page_count === 1 ? 'page' : 'pages'}` : null, size(file.size)].filter(Boolean).join(' · ')
  return (
    <Press accessibilityRole="button" accessibilityLabel={`Open ${file.filename}`} onPress={() => openFile(file)} scaleTo={0.985} pressedStyle={{ backgroundColor: c.surfacePressed }} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], borderBottomWidth: last ? 0 : 1, borderColor: c.border }}>
      <View style={{ width: 38, height: 46, borderRadius: 8, backgroundColor: c.dangerSoft, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 5 }}>
        <Icon name="document-text" size={18} color={c.danger} />
        <Text v="caption" style={{ fontSize: 9, lineHeight: 11, fontWeight: '700', color: c.danger, letterSpacing: 0.4 }}>
          PDF
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text v="callout" style={{ fontWeight: '600' }} numberOfLines={1}>
          {file.filename.replace(/\.pdf$/i, '')}
        </Text>
        <Text v="caption" tone="secondary" numberOfLines={1}>
          {facts}
        </Text>
      </View>
      <View style={{ height: 30, paddingHorizontal: space[3], borderRadius: radius.pill, backgroundColor: c.surfaceMuted, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Icon name="eye-outline" size={14} color={c.textSecondary} />
        <Text v="footnote" tone="secondary" style={{ fontWeight: '600' }}>
          View
        </Text>
      </View>
    </Press>
  )
}

export function OrderFiles({ orderId }: { orderId: string }) {
  const q = useOrderFiles(orderId)
  const files = q.data ?? []
  if (!files.length) return null
  return (
    <Reanimated.View entering={FadeIn.duration(220)} style={{ gap: space[2] }}>
      <SectionHeader label="Files" count={files.length} />
      <Card flush>
        {files.map((f, i) => (
          <FileRow key={f.id} file={f} last={i === files.length - 1} />
        ))}
      </Card>
    </Reanimated.View>
  )
}
