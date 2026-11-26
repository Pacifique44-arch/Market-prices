import { useEffect, useRef, useState } from 'react'
import Card from '../components/Card.jsx'
import EnvErrorAlert from '../components/EnvErrorAlert.jsx'
import PageHeader from '../components/PageHeader.jsx'
import { sendChatMessage } from '../lib/chat.js'
import { isSupabaseConfigured } from '../lib/supabase.js'

const MAX_LENGTH = 500
const COUNTER_THRESHOLD = 400

const SUGGESTED_QUESTIONS = [
  'Where is maize highest this week?',
  'Which market has the cheapest beans?',
  'Compare Musanze and Huye for Irish potatoes',
  'How have tomato prices changed in Kimironko?',
]

function formatLookup(lookup) {
  const tool = lookup?.tool || ''
  const args = lookup?.args || {}

  switch (tool) {
    case 'list_options':
      return 'Available crops and markets'
    case 'get_market_prices':
      return args.crop
        ? `Prices for ${args.crop} in all markets`
        : 'Prices across all markets'
    case 'get_price':
      if (args.crop && args.market) {
        return `Price for ${args.crop} in ${args.market}`
      }
      return 'Single market price'
    case 'compare_markets': {
      const marketList = Array.isArray(args.markets)
        ? args.markets.join(', ')
        : ''
      if (args.crop && marketList) {
        return `Comparison for ${args.crop} in ${marketList}`
      }
      return 'Market comparison'
    }
    case 'get_price_history':
      if (args.crop && args.market) {
        return `History for ${args.crop} in ${args.market}`
      }
      return '12-week price history'
    default:
      return tool || 'Price lookup'
  }
}

export default function AssistantPage() {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [waiting, setWaiting] = useState(false)
  const [errorInfo, setErrorInfo] = useState(null)

  const messagesEndRef = useRef(null)
  const textareaRef = useRef(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'end',
    })
  }, [messages, waiting, errorInfo])

  const submitConversation = async (nextMessages) => {
    setWaiting(true)
    setErrorInfo(null)

    try {
      const { reply, lookups } = await sendChatMessage(nextMessages)
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: reply,
          lookups,
        },
      ])
    } catch (err) {
      setErrorInfo({
        message:
          err?.message ||
          'The assistant is busy right now. Please try again in a minute.',
        retryMessages: nextMessages,
      })
    } finally {
      setWaiting(false)
    }
  }

  const handleSend = async (rawText) => {
    const text = (rawText ?? input).trim()
    if (!text || waiting || !isSupabaseConfigured) return
    if (text.length > MAX_LENGTH) return

    const userMsg = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
    }

    const nextMessages = [...messages, userMsg]
    setMessages(nextMessages)
    setInput('')
    await submitConversation(nextMessages)
  }

  const handleRetry = async () => {
    if (!errorInfo?.retryMessages || waiting) return
    await submitConversation(errorInfo.retryMessages)
  }

  const handleStartOver = () => {
    if (waiting) return
    setMessages([])
    setErrorInfo(null)
    setInput('')
    textareaRef.current?.focus()
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleFormSubmit = (e) => {
    e.preventDefault()
    handleSend()
  }

  const isEmpty = messages.length === 0 && !waiting && !errorInfo

  return (
    <section className="space-y-[36px]">
      <PageHeader
        title="Ask about prices"
        description="Ask in plain English where to sell your crop or how prices compare across markets. Answers come from the prices stored in this system."
        action={
          (messages.length > 0 || errorInfo) && (
            <button
              type="button"
              onClick={handleStartOver}
              disabled={waiting}
              className="btn-secondary"
            >
              Start over
            </button>
          )
        }
      />

      {!isSupabaseConfigured ? (
        <EnvErrorAlert />
      ) : (
        <Card
          noPadding
          className="flex h-[calc(100dvh-280px)] min-h-[420px] max-h-[680px] flex-col overflow-hidden"
        >
          {/* Scrollable message thread */}
          <div className="flex-1 space-y-[14px] overflow-y-auto overflow-x-hidden p-[16px] md:p-[24px]">
            {isEmpty ? (
              <div className="space-y-[14px]">
                <p className="text-[16px] font-normal text-[#505050]">
                  Try one of these questions to get started:
                </p>
                <div className="flex flex-wrap gap-[10px]">
                  {SUGGESTED_QUESTIONS.map((question) => (
                    <button
                      key={question}
                      type="button"
                      onClick={() => handleSend(question)}
                      className="min-h-[48px] cursor-pointer rounded-[8px] border border-[#0E0E0E33] bg-[#FFFFFF] px-[14px] py-[10px] text-left text-[15px] font-normal text-[#0E0E0E] transition-colors hover:border-[#0E0E0E] hover:bg-[#F5F5F5]"
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) =>
                  msg.role === 'user' ? (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-[8px] border border-[#E5E7EB] bg-[#F5F5F5] px-[16px] py-[14px] text-[16px] font-normal leading-[1.6] text-[#0E0E0E] whitespace-pre-wrap break-words">
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    <div key={msg.id} className="flex justify-start">
                      <div className="max-w-[92%] rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-[16px] py-[14px] text-[16px] font-normal leading-[1.6] text-[#0E0E0E] sm:max-w-[85%]">
                        <p className="whitespace-pre-wrap break-words">
                          {msg.content}
                        </p>

                        {Array.isArray(msg.lookups) &&
                          msg.lookups.length > 0 && (
                            <details className="mt-[14px] border-t border-[#E5E7EB] pt-[10px] text-[14px] font-normal text-[#505050]">
                              <summary className="cursor-pointer select-none text-[#505050] hover:text-[#0E0E0E]">
                                Data checked ({msg.lookups.length})
                              </summary>
                              <ul className="mt-[6px] list-disc space-y-[6px] pl-[20px] text-[#505050]">
                                {msg.lookups.map((item, idx) => (
                                  <li key={`${msg.id}-lookup-${idx}`}>
                                    {formatLookup(item)}
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                      </div>
                    </div>
                  ),
                )}

                {waiting && (
                  <div className="flex justify-start">
                    <div
                      role="status"
                      aria-live="polite"
                      className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-[16px] py-[14px] text-[16px] font-normal text-[#505050]"
                    >
                      Looking up prices...
                    </div>
                  </div>
                )}

                {errorInfo && (
                  <div className="flex justify-start">
                    <div
                      role="alert"
                      className="max-w-[92%] space-y-[14px] rounded-[8px] border border-[#B42318] bg-[#FFFFFF] p-[16px] text-[16px] font-normal sm:max-w-[85%]"
                    >
                      <p className="break-words text-[#B42318]">
                        {errorInfo.message}
                      </p>
                      <div>
                        <button
                          type="button"
                          onClick={handleRetry}
                          disabled={waiting}
                          className="btn-secondary"
                        >
                          Try again
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input fixed at bottom of chat card */}
          <form
            onSubmit={handleFormSubmit}
            className="border-t border-[#E5E7EB] bg-[#FFFFFF] p-[16px]"
          >
            <div className="flex items-end gap-[14px]">
              <div className="min-w-0 flex-1">
                <label htmlFor="chat-input" className="sr-only">
                  Ask a question about crop prices
                </label>
                <textarea
                  ref={textareaRef}
                  id="chat-input"
                  rows={2}
                  value={input}
                  maxLength={MAX_LENGTH}
                  disabled={waiting}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask about a crop or market..."
                  className="block w-full resize-none rounded-[4px] border border-[#0E0E0E33] bg-[#FFFFFF] px-[14px] py-[10px] text-[16px] font-normal leading-[1.4] text-[#0E0E0E] placeholder:text-[#505050] focus:border-[#1A6FD4] focus:outline-none disabled:bg-[#F5F5F5] disabled:text-[#505050]"
                />
              </div>
              <button
                type="submit"
                disabled={waiting || input.trim().length === 0}
                className="btn-primary shrink-0"
              >
                Send
              </button>
            </div>

            {input.length >= COUNTER_THRESHOLD && (
              <p
                className={[
                  'mt-[6px] text-right text-[13px] tabular-nums',
                  input.length >= MAX_LENGTH
                    ? 'text-[#B42318]'
                    : 'text-[#505050]',
                ].join(' ')}
              >
                {input.length}/{MAX_LENGTH}
              </p>
            )}
          </form>
        </Card>
      )}
    </section>
  )
}
