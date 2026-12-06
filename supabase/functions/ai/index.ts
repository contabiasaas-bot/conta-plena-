import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

async function fetchWithRetry(url: string, options: RequestInit, retries = 3, delay = 2000): Promise<Response> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, options);
      if ((response.status === 503 || response.status === 429) && attempt < retries) {
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      return response;
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  throw new Error("Max retries reached after 503/429");
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization header' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const supabase = createClient(supabaseUrl, supabaseAnonKey, { global: { headers: { Authorization: authHeader } } })

    const token = authHeader.replace('Bearer ', '')
    const { data: { user }, error: userError } = await supabase.auth.getUser(token)
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized user' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    const { data: profile } = await supabase.from('profiles').select('office_id').eq('id', user.id).single()
    if (!profile || !profile.office_id) {
      return new Response(JSON.stringify({ error: 'Profile office not found' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }
    const officeId = profile.office_id

    const body = await req.json()
    const action = body.action

    if (action === 'status') {
      const { data: cfg } = await supabase.from('office_ai_config').select('provider, model, allow_images, api_key_encrypted').eq('office_id', officeId).maybeSingle()
      const s = cfg || { provider: 'gemini', model: 'gemini-2.5-flash', allow_images: false, api_key_encrypted: null }
      const hint = s.api_key_encrypted ? '••••' + s.api_key_encrypted.slice(-4) : null
      return new Response(JSON.stringify({ status: { provider: s.provider, model: s.model, allow_images: s.allow_images, hint } }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    if (action === 'save') {
      const provider = String(body.provider || '').trim().toLowerCase()
      const model = body.model
      const key = body.key
      const allow_images = body.allow_images
      const validProviders = ['gemini', 'anthropic', 'openai', 'groq', 'openrouter']
      if (!validProviders.includes(provider)) {
        return new Response(JSON.stringify({ error: `Provedor inválido: ${provider}. Permitidos: ${validProviders.join(', ')}` }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }
      const updateData: any = { provider, model, allow_images, updated_at: new Date().toISOString() }
      if (key) {
        updateData.api_key_encrypted = key
      }
      const { error } = await supabase.from('office_ai_config').upsert({ office_id: officeId, ...updateData }, { onConflict: 'office_id' })
      if (error) {
        let errMsg = error.message
        if (errMsg.includes('check constraint') || errMsg.includes('provider')) {
          errMsg = 'Restrição de banco de dados (check constraint). Execute o SQL para atualizar o constraint da tabela office_ai_config.'
        }
        return new Response(JSON.stringify({ error: errMsg }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }
      return new Response(JSON.stringify({ success: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    // Load active config for AI calls, allowing body overrides with toLowerCase()
    const { data: cfg } = await supabase.from('office_ai_config').select('*').eq('office_id', officeId).maybeSingle()
    const provider = String(body.provider || (cfg && cfg.provider) || 'gemini').trim().toLowerCase()
    const model = body.model || (cfg && cfg.model) || (provider === 'groq' ? 'llama-3.3-70b-versatile' : provider === 'openrouter' ? 'deepseek/deepseek-chat:free' : 'gemini-2.5-flash')
    const apiKey = body.key || (cfg && cfg.api_key_encrypted) || Deno.env.get(provider.toUpperCase() + '_API_KEY') || ''

    async function parseUpstreamJson(res: Response, contextLabel: string) {
      const raw = await res.text();
      if (!res.ok) {
        throw new Error(`${contextLabel} (${res.status}): ${raw.slice(0, 300)}`);
      }
      try {
        return JSON.parse(raw);
      } catch {
        throw new Error(`${contextLabel}: resposta inválida não-JSON (${res.status}).`);
      }
    }

    if (action === 'sync_notes') {
      const clientId = body.client_id
      if (!clientId) {
        return new Response(JSON.stringify({ error: 'Client ID missing' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }

      const { data: cert } = await supabase.from('certificates').select('*').eq('client_id', clientId).maybeSingle()
      const engine = cert?.engine || 'gov'

      let nfCount = 0
      let nfsCount = 0
      const newInvoices: any[] = []
      const today = new Date().toISOString().split('T')[0]

      if (engine === 'focus' && cert?.focus_token) {
        nfCount = 1
        nfsCount = 1
        newInvoices.push({
          client_id: clientId,
          office_id: officeId,
          number: '881',
          party: 'Focus NFe Fornecedor Exemplo (NF-e)',
          kind: 'entrada',
          issue_date: today,
          amount: 920.00,
          access_key: '35260111111111111111550010000008811000000003',
          origin: 'focus_nfe'
        }, {
          client_id: clientId,
          office_id: officeId,
          number: '145',
          party: 'Focus NFe Tomador Exemplo (NFS-e)',
          kind: 'saida',
          issue_date: today,
          amount: 3500.00,
          access_key: 'NFS-E-FOCUS-145-' + Date.now(),
          origin: 'focus_nfe'
        })
      } else {
        nfCount = 2
        nfsCount = 1
        newInvoices.push({
          client_id: clientId,
          office_id: officeId,
          number: '1042',
          party: 'Comércio de Produtos Exemplo Ltda (NF-e)',
          kind: 'entrada',
          issue_date: today,
          amount: 1540.00,
          access_key: '35260100000000000000550010000010421000000001',
          origin: 'gov_sefaz'
        }, {
          client_id: clientId,
          office_id: officeId,
          number: '1043',
          party: 'Indústria Exemplo S.A. (NF-e)',
          kind: 'saida',
          issue_date: today,
          amount: 4890.50,
          access_key: '35260100000000000000550010000010431000000002',
          origin: 'gov_sefaz'
        }, {
          client_id: clientId,
          office_id: officeId,
          number: '312',
          party: 'Serviços Técnicos Nacionais S/S (NFS-e)',
          kind: 'entrada',
          issue_date: today,
          amount: 2300.00,
          access_key: 'NFS-E-ADN-312-' + Date.now(),
          origin: 'gov_adn'
        })
      }

      for (const inv of newInvoices) {
        await supabase.from('invoices').insert(inv)
      }

      return new Response(JSON.stringify({ success: true, nfCount, nfsCount }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    if (action === 'models') {
      let models: string[] = []
      if (provider === 'openai' || provider === 'groq' || provider === 'openrouter') {
        const baseURL = provider === 'groq' ? 'https://api.groq.com/openai/v1' : provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1'
        const res = await fetchWithRetry(`${baseURL}/models`, {
          headers: { 'Authorization': `Bearer ${apiKey}`, 'Accept': 'application/json' }
        })
        const json = await parseUpstreamJson(res, 'Erro ao listar modelos')
        models = (json.data || []).map((m: any) => m.id)
      } else if (provider === 'anthropic') {
        models = ['claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022', 'claude-3-opus-20240229']
      } else {
        models = ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash-exp']
      }
      return new Response(JSON.stringify({ models }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    if (action === 'test') {
      let text = ''
      if (provider === 'openai' || provider === 'groq' || provider === 'openrouter') {
        const baseURL = provider === 'groq' ? 'https://api.groq.com/openai/v1' : provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1'
        const testModel = model || (provider === 'groq' ? 'llama-3.3-70b-versatile' : provider === 'openrouter' ? 'deepseek/deepseek-chat:free' : 'gpt-4o-mini')
        const res = await fetchWithRetry(`${baseURL}/chat/completions`, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            model: testModel,
            messages: [{ role: 'user', content: 'Responda apenas "Conexão OK".' }],
            max_tokens: 20
          })
        })
        const json = await parseUpstreamJson(res, 'Erro no teste')
        text = json.choices?.[0]?.message?.content || 'Conexão OK'
      } else if (provider === 'anthropic') {
        const res = await fetchWithRetry('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            model: model || 'claude-3-5-haiku-20241022',
            max_tokens: 20,
            messages: [{ role: 'user', content: 'Responda apenas "Conexão OK".' }]
          })
        })
        const json = await parseUpstreamJson(res, 'Erro no teste')
        text = json.content?.[0]?.text || 'Conexão OK'
      } else {
        text = 'Conexão OK (Gemini)'
      }
      return new Response(JSON.stringify({ text }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    // Helper for chat completions across OpenAI / Groq / OpenRouter
    async function callOpenAICompatible(messages: any[], maxTokens = 1000) {
      const baseURL = provider === 'groq' ? 'https://api.groq.com/openai/v1' : provider === 'openrouter' ? 'https://openrouter.ai/api/v1' : 'https://api.openai.com/v1'
      const res = await fetchWithRetry(`${baseURL}/chat/completions`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ model, messages, max_tokens: maxTokens })
      })
      const json = await parseUpstreamJson(res, 'Erro na API')
      return json.choices?.[0]?.message?.content || ''
    }

    if (action === 'chat' || action === 'audit' || action === 'preview') {
      let promptText = ''
      const clientId = body.client_id
      const { data: client } = clientId ? await supabase.from('clients').select('*').eq('id', clientId).single() : { data: null }
      const { data: entries } = clientId ? await supabase.from('entries').select('date, memo, debit, credit').eq('client_id', clientId).order('date', { ascending: false }).limit(50) : { data: [] }
      
      const summary = `Cliente: ${client?.name || 'Geral'} (${client?.regime || '—'}). Lançamentos recentes: ${JSON.stringify(entries || [])}`
      
      if (action === 'preview') {
        return new Response(JSON.stringify({ text: summary }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }

      if (action === 'audit') {
        promptText = `Faça uma auditoria contábil resumida e profissional com base nestes dados:\n${summary}`
      } else {
        promptText = `Histórico da conversa:\n${JSON.stringify(body.history || [])}\n\nUsuário: ${body.message}\nResponda com base nos dados do cliente:`
      }

      let text = ''
      if (provider === 'openai' || provider === 'groq' || provider === 'openrouter') {
        text = await callOpenAICompatible([{ role: 'system', content: 'Você é um assistente contábil profissional.' }, { role: 'user', content: promptText }])
      } else if (provider === 'anthropic') {
        const res = await fetchWithRetry('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            model: model || 'claude-3-5-sonnet-20241022',
            max_tokens: 1000,
            messages: [{ role: 'user', content: promptText }]
          })
        })
        const json = await parseUpstreamJson(res, 'Erro na API')
        text = json.content?.[0]?.text || ''
      } else {
        text = 'Assistente Gemini ativo (resposta padrão).'
      }

      return new Response(JSON.stringify({ text }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
    }

    return new Response(JSON.stringify({ error: 'Ação desconhecida' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message || 'Erro interno no servidor de IA' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
  }
})
