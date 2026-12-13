import { useRef, useState, type ComponentRef } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { space, useTheme } from '@/theme'
import { feel } from './haptics'
import { Text } from './kit'

export const CODE_LENGTH = 6

export function CodeBoxes({ value, onChange, onComplete, disabled, invalid }: { value: string; onChange: (v: string) => void; onComplete: (v: string) => void; disabled: boolean; invalid: boolean }) {
  const { c } = useTheme()
  const input = useRef<ComponentRef<typeof TextInput>>(null)
  const [focus, setFocus] = useState(true)
  const set = (raw: string) => {
    const code = raw.replace(/\D/g, '').slice(0, CODE_LENGTH)
    if (code === value) return
    if (code.length > value.length) feel('pick')
    onChange(code)
    if (code.length === CODE_LENGTH) onComplete(code)
  }
  return (
    <Pressable accessibilityLabel="Six-digit sign-in code" onPress={() => input.current?.focus()} style={{ flexDirection: 'row', gap: space[2], justifyContent: 'space-between' }}>
      {Array.from({ length: CODE_LENGTH }, (_, i) => {
        const digit = value[i] ?? ''
        const here = focus && !disabled && (i === value.length || (i === CODE_LENGTH - 1 && value.length === CODE_LENGTH))
        return (
          <View key={i} style={{ flex: 1, height: 60, borderRadius: 14, borderWidth: here || invalid ? 2 : 1, borderColor: invalid ? c.danger : here ? c.accent : digit ? c.borderStrong : c.border, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.6 : 1 }}>
            <Text v="title" style={{ fontVariant: ['tabular-nums'] }}>
              {digit}
            </Text>
            {here && !digit ? <View style={{ position: 'absolute', width: 2, height: 22, borderRadius: 1, backgroundColor: c.accent }} /> : null}
          </View>
        )
      })}
      <TextInput
        ref={input}
        value={value}
        onChangeText={set}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        editable={!disabled}
        autoFocus
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={CODE_LENGTH}
        caretHidden
        accessibilityLabel="Sign-in code"
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.01, color: 'transparent', backgroundColor: 'transparent', borderWidth: 0 }}
      />
    </Pressable>
  )
}
