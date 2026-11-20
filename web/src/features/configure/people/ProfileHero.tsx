import { Avatar } from '@/shared/ui/Avatar'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'

export function ProfileHero({ name, chips }: { name: string; chips: readonly string[] }) {
  return (
    <Card padded>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <Avatar name={name} big />
        <div className="grid min-w-0 flex-1 basis-64 gap-2">
          <h1 className="tf-page-title">{name}</h1>
          {chips.length ? (
            <div className="flex flex-wrap gap-2">
              {chips.map((c) => (
                <Chip key={c} plain>
                  {c}
                </Chip>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  )
}
