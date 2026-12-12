import { Image } from 'expo-image'
import * as Haptics from 'expo-haptics'
import * as ImagePicker from 'expo-image-picker'
import { useState } from 'react'
import { Platform, Pressable, View } from 'react-native'
import { useRecordPetty } from '@/data/hooks'
import { keepReceipt, receiptKey } from '@/data/receipts'
import type { PettyBox } from '@/data/types'
import { radius, space, useTheme } from '@/theme'
import { inr } from '@/ui/format'
import { Banner, Button, Field, Icon, Segmented, Sheet, Text } from '@/ui/kit'

type Kind = 'debit' | 'credit'
type When = 'today' | 'yesterday'

const AMOUNT = /^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/

const localDate = (back: number) => {
  const d = new Date()
  d.setDate(d.getDate() - back)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function EntrySheet({ box, open, onClose }: { box: PettyBox; open: boolean; onClose: () => void }) {
  const { c } = useTheme()
  const save = useRecordPetty(box.id)
  const [kind, setKind] = useState<Kind>('debit')
  const [what, setWhat] = useState('')
  const [party, setParty] = useState('')
  const [amount, setAmount] = useState('')
  const [when, setWhen] = useState<When>('today')
  const [photo, setPhoto] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const reset = () => {
    setKind('debit')
    setWhat('')
    setParty('')
    setAmount('')
    setWhen('today')
    setPhoto(null)
    setProblem(null)
    save.reset()
  }
  const close = () => {
    reset()
    onClose()
  }

  const pick = async (camera: boolean) => {
    setProblem(null)
    if (camera && Platform.OS !== 'web') {
      const p = await ImagePicker.requestCameraPermissionsAsync()
      if (!p.granted) {
        setProblem('Camera access is off for Title CRM. You can turn it on in your phone settings, or choose a photo instead.')
        return
      }
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, allowsEditing: true }
    const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts)
    if (!r.canceled && r.assets[0]) setPhoto(r.assets[0].uri)
  }

  const cleanAmount = amount.replace(/,/g, '').trim()
  const limit = Number(box.entry_limit)
  const amountError = !cleanAmount ? null : !AMOUNT.test(cleanAmount) || Number(cleanAmount) <= 0 ? 'Enter an amount like 450 or 450.50.' : kind === 'debit' && Number(cleanAmount) > limit ? `Each payment can be up to ${inr(box.entry_limit)}.` : kind === 'debit' && Number(cleanAmount) > Number(box.balance) ? `Only ${inr(box.balance)} is left in the box.` : null
  const ready = !!what.trim() && !!cleanAmount && !amountError

  const submit = () =>
    save.mutate(
      { kind, what: what.trim(), party: party.trim() || null, amount: Number(cleanAmount).toFixed(2), occurred_on: localDate(when === 'today' ? 0 : 1), receipt: !!photo || kind === 'credit' },
      {
        onSuccess: (row) => {
          if (photo) keepReceipt(receiptKey(box.id, row.voucher), photo)
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          close()
        },
      },
    )

  return (
    <Sheet open={open} onClose={close} title="Add a cash entry" subtitle={`${box.name} · ${inr(box.balance)} left`}>
      <Segmented
        options={[
          ['debit', 'Paid out'],
          ['credit', 'Added to the box'],
        ]}
        value={kind}
        onChange={setKind}
      />
      <Field label={kind === 'debit' ? 'What was it for' : 'Where the cash came from'} value={what} onChange={setWhat} placeholder={kind === 'debit' ? 'Tea for the night shift' : 'Top-up from the bank'} maxLength={200} />
      <View style={{ flexDirection: 'row', gap: space[3] }}>
        <View style={{ flex: 1 }}>
          <Field label="Amount (₹)" value={amount} onChange={setAmount} placeholder="0" keyboardType="decimal-pad" error={amountError} />
        </View>
        {kind === 'debit' ? (
          <View style={{ flex: 1 }}>
            <Field label="Paid to" value={party} onChange={setParty} placeholder="Shop or person" maxLength={120} />
          </View>
        ) : null}
      </View>
      <Segmented
        options={[
          ['today', 'Today'],
          ['yesterday', 'Yesterday'],
        ]}
        value={when}
        onChange={setWhen}
      />
      {kind === 'debit' ? (
        photo ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[2], borderRadius: radius.control, backgroundColor: c.surface }}>
            <Image source={{ uri: photo }} style={{ width: 56, height: 56, borderRadius: radius.control - 4 }} contentFit="cover" accessibilityLabel="Receipt photo" />
            <View style={{ flex: 1 }}>
              <Text v="subhead" style={{ fontWeight: '500' }}>
                Receipt attached
              </Text>
              <Text v="footnote" tone="muted">
                This entry counts as having a receipt.
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Remove the receipt photo" hitSlop={10} onPress={() => setPhoto(null)}>
              <Icon name="close-circle" size={22} color={c.textMuted} />
            </Pressable>
          </View>
        ) : (
          <View style={{ gap: space[2] }}>
            <View style={{ flexDirection: 'row', gap: space[2] }}>
              <Button label="Take photo" icon="camera-outline" variant="secondary" size="md" onPress={() => void pick(true)} style={{ flex: 1 }} />
              <Button label="Choose photo" icon="image-outline" variant="outline" size="md" onPress={() => void pick(false)} style={{ flex: 1 }} />
            </View>
            <Text v="footnote" tone="muted">
              Without a receipt, this entry is added to the box&apos;s &quot;without a receipt&quot; count.
            </Text>
          </View>
        )
      ) : null}
      {problem ? <Banner tone="warning" text={problem} /> : null}
      {save.error ? <Banner tone="danger" text={save.error instanceof Error ? save.error.message : 'Could not save the entry.'} /> : null}
      <Button label={kind === 'debit' ? 'Save payment' : 'Save top-up'} onPress={submit} busy={save.isPending} disabled={!ready} reason={!what.trim() ? 'Add what it was for' : !cleanAmount ? 'Add the amount' : undefined} />
    </Sheet>
  )
}
