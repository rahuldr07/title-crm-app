import { useMemo } from 'react'
import { StyleSheet } from 'react-native'
import { WebView } from 'react-native-webview'
import { useTheme } from '@/theme'
import { pdfPage, type PdfEvent } from './pdfpage'

export function PdfView({ data, onEvent }: { data: string; onEvent: (e: PdfEvent) => void }) {
  const { c, dark } = useTheme()
  const html = useMemo(() => pdfPage(data, c.background, dark ? '#f4f4f2' : '#ffffff'), [data, c.background, dark])
  return (
    <WebView
      originWhitelist={['*']}
      source={{ html, baseUrl: 'https://viewer.titlecrm.local/' }}
      style={[StyleSheet.absoluteFill, { backgroundColor: c.background }]}
      containerStyle={{ backgroundColor: c.background }}
      onMessage={(e) => {
        try {
          onEvent(JSON.parse(e.nativeEvent.data) as PdfEvent)
        } catch {
          onEvent({ type: 'error', message: 'Could not read this file.' })
        }
      }}
      onShouldStartLoadWithRequest={(r) => r.url.startsWith('https://viewer.titlecrm.local') || r.url.startsWith('about:') || r.url.startsWith('blob:')}
      setSupportMultipleWindows={false}
      allowsLinkPreview={false}
      bounces
      overScrollMode="never"
      setBuiltInZoomControls
      setDisplayZoomControls={false}
      showsVerticalScrollIndicator={false}
      textZoom={100}
      webviewDebuggingEnabled={__DEV__}
    />
  )
}
