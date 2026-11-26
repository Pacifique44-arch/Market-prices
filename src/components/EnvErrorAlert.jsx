import { missingSupabaseEnvVars } from '../lib/supabase.js'
import Alert from './Alert.jsx'

export default function EnvErrorAlert() {
  return (
    <Alert
      variant="error"
      title="Supabase environment variables are missing"
    >
      <p className="text-[#505050]">
        Missing:{' '}
        <code className="rounded-[4px] bg-[#F5F5F5] px-[6px] py-[2px] text-[15px] text-[#0E0E0E]">
          {missingSupabaseEnvVars.join(', ')}
        </code>
      </p>
      <p className="mt-[6px] text-[#505050]">
        Copy{' '}
        <code className="rounded-[4px] bg-[#F5F5F5] px-[6px] py-[2px] text-[15px] text-[#0E0E0E]">
          .env.example
        </code>{' '}
        to{' '}
        <code className="rounded-[4px] bg-[#F5F5F5] px-[6px] py-[2px] text-[15px] text-[#0E0E0E]">
          .env
        </code>
        , add your Supabase project URL and anon key, and restart the dev server.
      </p>
    </Alert>
  )
}
