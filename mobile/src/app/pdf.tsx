import { router, useLocalSearchParams } from 'expo-router'
import { useCallback, useState } from 'react'
import { View } from 'react-native'
import Reanimated, { FadeIn, FadeOut } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFileData } from '@/data/hooks'
import { layout, radius, space, useTheme } from '@/theme'
import { Failed, RoundButton, Text } from '@/ui/kit'
import type { PdfEvent } from '@/ui/pdfpage'
import { PdfView } from '@/ui/pdfview'

function Sheets() {
  const { c } = useTheme()
  return (
    <Reanimated.View exiting={FadeOut.duration(200)} style={{ position: 'absolute', inset: 0, paddingHorizontal: space[3], paddingTop: space[3], gap: space[3], alignItems: 'center' }}>
      {[0, 1].map((i) => (
        <View key={i} style={{ width: '100%', maxWidth: 880, aspectRatio: 612 / 792, borderRadius: 8, backgroundColor: c.surface, padding: space[6], gap: space[3] }}>
          <View style={{ width: '30%', height: 8, borderRadius: 4, backgroundColor: c.surfaceMuted }} />
          <View style={{ width: '62%', height: 18, borderRadius: 6, backgroundColor: c.surfaceMuted }} />
          {[92, 80, 86, 70, 88, 64].map((w, n) => (
            <View key={n} style={{ width: `${w}%`, height: 8, borderRadius: 4, backgroundColor: c.surfaceMuted }} />
          ))}
        </View>
      ))}
    </Reanimated.View>
  )
}

export default function PdfScreen() {
  const { id = '', name = 'Document' } = useLocalSearchParams<{ id: string; name: string }>()
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const file = useFileData(id)
  const [pages, setPages] = useState(0)
  const [page, setPage] = useState(1)
  const [broken, setBroken] = useState<string | null>(null)
  const onEvent = useCallback((e: PdfEvent) => {
    if (e.type === 'ready') setPages(e.pages)
    else if (e.type === 'page') setPage(e.n)
    else setBroken(e.message)
  }, [])
  const title = name.replace(/\.pdf$/i, '')
  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ paddingTop: insets.top + space[2], paddingHorizontal: layout.gutter, paddingBottom: space[2], flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <RoundButton icon="close" label="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/orders'))} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text v="headline" numberOfLines={1}>
            {title}
          </Text>
          <Text v="caption" tone="secondary" numberOfLines={1}>
            {pages ? `${pages} ${pages === 1 ? 'page' : 'pages'} · PDF` : 'Opening…'}
          </Text>
        </View>
      </View>
      <View style={{ flex: 1 }}>
        {file.data && !broken ? <PdfView data={file.data} onEvent={onEvent} /> : null}
        {file.isError || broken ? (
          <Failed error={file.error ?? new Error(`This file could not be shown. ${broken ?? ''}`.trim())} onRetry={() => (setBroken(null), void file.refetch())} />
        ) : null}
        {!pages && !file.isError && !broken ? <Sheets /> : null}
        {pages > 1 ? (
          <Reanimated.View entering={FadeIn.duration(220)} pointerEvents="none" style={{ position: 'absolute', alignSelf: 'center', bottom: insets.bottom + space[4], paddingHorizontal: space[3], paddingVertical: 6, borderRadius: radius.pill, backgroundColor: 'rgba(20,20,18,0.78)' }}>
            <Text v="caption" style={{ color: '#fff', fontWeight: '600', fontVariant: ['tabular-nums'] }}>{`${page} of ${pages}`}</Text>
          </Reanimated.View>
        ) : null}
      </View>
    </View>
  )
}
