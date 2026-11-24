import { useEffect, useRef } from 'react'
import { CHAT_PANEL_ID, closeChat, openChat, useChatPanel } from '@/domain/chat/chatPanel'
import { ORDER_START, useChatSource } from '@/domain/chat/source'
import { useGo } from '@/shared/hooks/useGo'
import { IconButton } from '@/shared/ui/Button'
import { Glyph } from '@/shared/ui/IntentIcon'
import { useUi } from '@/shared/ui/UiProvider'
import { ConversationList } from './ConversationList'
import { Details } from './Details'
import { OrderStart } from './OrderStart'
import { Thread } from './Thread'

export function ChatPanel({ mode, focus = 0 }: { mode: 'docked' | 'floating'; focus?: number }) {
  const self = useRef<HTMLElement>(null)
  const source = useChatSource()
  const { conversationId } = useChatPanel()
  const navigate = useGo()
  const { openModal, closeModal } = useUi()
  const conv = source.conversations().find((c) => c.id === conversationId)
  const start = !conv && conversationId?.startsWith(ORDER_START) ? conversationId.slice(ORDER_START.length) : null
  useEffect(() => {
    if (focus) self.current?.focus()
  }, [focus])
  useEffect(() => {
    if (document.activeElement === document.body) self.current?.focus()
  }, [conversationId])
  const close = () => {
    closeChat()
    document.querySelector<HTMLElement>(`[aria-controls="${CHAT_PANEL_ID}"]`)?.focus()
  }
  return (
    <aside
      id={CHAT_PANEL_ID}
      ref={self}
      role="complementary"
      aria-label="Chat"
      className="tf-chat"
      data-mode={mode}
      data-chat=""
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return
        e.preventDefault()
        close()
      }}
    >
      <div className="tf-chat__head">
        {conv || start ? (
          <IconButton size="icon" label="Back to conversations" onClick={() => openChat(null)}>
            <Glyph>
              <path d="M10 3 5 8l5 5" />
            </Glyph>
          </IconButton>
        ) : null}
        <h2 className="tf-sheet__title truncate">{conv?.title ?? (start ? 'Order thread' : 'Chat')}</h2>
        {conv ? (
          <IconButton
            size="icon"
            label="Conversation details"
            onClick={() =>
              openModal({
                title: 'Conversation details',
                body: (
                  <Details
                    id={conv.id}
                    onGone={() => {
                      closeModal()
                      openChat(null)
                    }}
                  />
                ),
              })
            }
          >
            <Glyph>
              <circle cx="8" cy="8" r="6" />
              <path d="M8 7.5v3.5M8 5h0" />
            </Glyph>
          </IconButton>
        ) : null}
        <IconButton size="icon" label="Open chat as a page" onClick={() => (conv ? navigate({ to: '/chat/$id', params: { id: conv.id } }) : navigate({ to: '/chat' }))}>
          <Glyph>
            <path d="M9 3h4v4M13 3 7 9M11 9v4H3V5h4" />
          </Glyph>
        </IconButton>
        <IconButton size="icon" label="Close chat" onClick={close}>
          <Glyph>
            <path d="m4 4 8 8M12 4l-8 8" />
          </Glyph>
        </IconButton>
      </div>
      {conv ? (
        <div className="tf-chat__body flex flex-col overflow-hidden p-0">
          <Thread key={conv.id} conv={conv} />
        </div>
      ) : start ? (
        <div className="tf-chat__body flex flex-col overflow-hidden p-0">
          <OrderStart key={start} orderId={start} onOpen={openChat} />
        </div>
      ) : (
        <div className="tf-chat__body">
          <ConversationList open={(id) => openChat(id)} />
        </div>
      )}
    </aside>
  )
}
