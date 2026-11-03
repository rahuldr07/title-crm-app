import { useStageName } from '@/domain/company/naming'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'

export function useBudgetHelp() {
  const { openModal } = useUi()
  const stageName = useStageName()

  return () =>
    openModal({
      title: 'What “inside your budget” means',
      body: (
        <>
          <List>
            <ListItem
              title="The stage budget"
              detail="the share of the client promise this stage is allowed"
              right="set per product"
            />
            <ListItem title="Inside budget" detail="you finished the stage within that share" />
            <ListItem
              title="Compared against"
              detail="other people doing the same stages, not the company average"
            />
          </List>
          <p className="mt-3 text-13">
            Stages differ enormously — {stageName('RTS')} finishes inside budget almost every time and {stageName('Search')} barely
            60% of the time. Comparing you against the company average would say more about which
            stage you work on than about you.
          </p>
        </>
      ),
    })
}
