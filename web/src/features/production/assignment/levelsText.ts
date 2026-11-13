import type { Gap } from '@/domain/assignment/qualification'

export const gapWhere = (g: Gap): string => g.pr

export const levelsNoticeTitle = (held: number, gaps: number, moved: number): string =>
  [
    held ? `${held} order${held === 1 ? '' : 's'} held today` : '',
    gaps ? `${gaps} product${gaps === 1 ? '' : 's'} no searcher works` : '',
    moved ? `${moved} ${moved === 1 ? 'person’s' : 'people’s'} product list changed when lists were added` : '',
  ]
    .filter(Boolean)
    .join(' · ')

export const gapsSentence = (gaps: Gap[]): string =>
  gaps.length
    ? `Nothing can be given for ${gaps.slice(0, 3).map(gapWhere).join(', ')}${
        gaps.length > 3 ? ` and ${gaps.length - 3} more` : ''
      }.`
    : 'Every product has a searcher. '

export const onLevelSentence = (n: number): string =>
  n
    ? `${n} ${n === 1 ? 'person is' : 'people are'} on this list, so a change here moves ${n === 1 ? 'them' : 'them all'} straight away.`
    : 'Nobody is on this list yet, so changing it moves nobody.'

export const levelBadge = (n: string): string | undefined => (n.match(/\d+/) ?? [n.slice(0, 2)])[0]
