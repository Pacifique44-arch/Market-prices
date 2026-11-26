import { isSupabaseConfigured, supabase } from './supabase.js'

async function extractErrorMessage(error) {
  if (!error) return 'Could not reach the assistant. Please try again.'

  const ctx = error.context
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json()
      if (body && typeof body.error === 'string' && body.error.trim()) {
        return body.error.trim()
      }
    } catch {
      // Fall through to text / default message
    }
  }

  if (ctx && typeof ctx.text === 'function') {
    try {
      const text = await ctx.text()
      if (text && text.trim().length > 0 && text.trim().length < 300) {
        try {
          const parsed = JSON.parse(text)
          if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
            return parsed.error.trim()
          }
        } catch {
          return text.trim()
        }
      }
    } catch {
      // Fall through
    }
  }

  if (typeof error.message === 'string' && error.message.trim()) {
    if (error.message.includes('Failed to send a request to the Edge Function')) {
      return 'Could not reach the assistant right now. Check that the chat Edge Function is deployed and try again.'
    }
    return error.message.trim()
  }

  return 'The assistant is busy right now. Please try again in a minute.'
}

/**
 * Sends the conversation to the `chat` Supabase Edge Function and returns `{ reply, lookups }`.
 */
export async function sendChatMessage(messages) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase environment variables are not configured.')
  }

  const payload = messages.map((m) => ({
    role: m.role,
    content: m.content,
  }))

  const { data, error } = await supabase.functions.invoke('chat', {
    body: { messages: payload },
  })

  if (error) {
    throw new Error(await extractErrorMessage(error))
  }

  if (data && typeof data.error === 'string' && data.error.trim()) {
    throw new Error(data.error.trim())
  }

  if (!data || typeof data.reply !== 'string') {
    throw new Error('The assistant returned an unexpected response. Please try again.')
  }

  return {
    reply: data.reply,
    lookups: Array.isArray(data.lookups) ? data.lookups : [],
  }
}

