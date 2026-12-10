import { z } from 'https://esm.sh/zod@3.24.2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getServiceClient, sha256Hex } from '../_shared/supabase.ts';
import {
  IntakeOutputSchema,
  computePriorityBase,
  parseRequestFallback,
  type IntakeOutput,
} from '../_shared/domain.ts';

const RequestBodySchema = z.object({
  message: z.string().min(1).max(2000),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  phone: z.string().max(30).optional(),
  is_simulated: z.boolean().optional().default(false),
});

const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    language: { type: 'STRING' },
    location_text: { type: 'STRING', nullable: true },
    location_id: {
      type: 'STRING',
      enum: ['H', 'W', 'V', 'S', 'K', 'B', 'E', 'R'],
      nullable: true,
    },
    need_type: {
      type: 'STRING',
      enum: ['water', 'food', 'medicine', 'rescue', 'shelter'],
    },
    secondary_need_type: {
      type: 'STRING',
      enum: ['water', 'food', 'medicine', 'rescue', 'shelter'],
      nullable: true,
    },
    people_count: { type: 'INTEGER' },
    vulnerable_groups: { type: 'ARRAY', items: { type: 'STRING' } },
    urgency: { type: 'INTEGER' },
    confidence: { type: 'NUMBER' },
    clarifying_question: { type: 'STRING', nullable: true },
  },
  required: [
    'language',
    'location_text',
    'location_id',
    'need_type',
    'people_count',
    'vulnerable_groups',
    'urgency',
    'confidence',
    'clarifying_question',
  ],
};

async function callGeminiIntake(message: string): Promise<IntakeOutput | null> {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) return null;

  const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-2.5-flash';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const systemPrompt = `You are the Intake Agent for ReliefSwarm, a disaster relief system in Telangana and Andhra Pradesh, India.
Extract structured relief request data from English, Telugu, Hindi, or romanised Telugu.
Valid location_id values ONLY:
- H: Hyderabad
- W: Warangal
- V: Vijayawada
- S: Suryapet
- K: Khammam
- B: Bhadrachalam
- E: Eluru
- R: Rajahmundry / Rajamahendravaram
NEVER guess a location_id if none of these towns is mentioned: set location_id to null, confidence < 0.5, and provide a short clarifying_question.
If two distinct needs are requested in one message, set need_type to the most urgent and secondary_need_type to the second.`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: message }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
          responseSchema: GEMINI_RESPONSE_SCHEMA,
        },
      }),
    });
    clearTimeout(timeout);

    if (!res.ok) return null;
    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof rawText !== 'string') return null;

    const parsed = JSON.parse(rawText);
    const validated = IntakeOutputSchema.safeParse(parsed);
    return validated.success ? validated.data : null;
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const body = await req.json();
    const input = RequestBodySchema.safeParse(body);
    if (!input.success) {
      return jsonResponse({ error: 'Invalid input', details: input.error.flatten() }, 400);
    }

    const supabase = getServiceClient();

    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
    const ipHash = await sha256Hex(`intake:${clientIp}`);
    const { data: allowed } = await supabase.rpc('check_rate_limit', {
      p_key: ipHash,
      p_max_requests: 25,
      p_window_seconds: 60,
    });
    if (allowed === false) {
      return jsonResponse({ error: 'Rate limit exceeded. Please wait a minute.' }, 429);
    }

    const phoneHash = input.data.phone ? await sha256Hex(input.data.phone) : null;

    let parsed = await callGeminiIntake(input.data.message);
    let usedFallback = false;
    if (!parsed) {
      parsed = parseRequestFallback(input.data.message);
      usedFallback = true;
    }

    const needsClarification = parsed.confidence < 0.6 || parsed.location_id === null;

    const { data: reqRow, error: reqErr } = await supabase
      .from('relief_requests')
      .insert({
        raw_text: input.data.message.slice(0, 1000),
        phone_hash: phoneHash,
        lat: input.data.lat ?? null,
        lng: input.data.lng ?? null,
        parsed_json: parsed,
        status: needsClarification ? 'needs_clarification' : 'parsed',
        clarifying_question: parsed.clarifying_question,
        used_fallback: usedFallback,
        is_simulated: input.data.is_simulated,
      })
      .select('id')
      .single();

    if (reqErr || !reqRow) {
      return jsonResponse({ error: 'Failed to store relief request' }, 500);
    }

    if (needsClarification) {
      await supabase.from('agent_events').insert({
        agent_name: 'intake',
        event_type: 'needs_clarification',
        reasoning: `Intake (${usedFallback ? 'rule-based fallback' : 'Gemini'}): confidence ${parsed.confidence.toFixed(2)}. Asked sender: ${parsed.clarifying_question ?? 'Clarify location and need.'}`,
        is_simulated: input.data.is_simulated,
      });

      return jsonResponse({
        request_id: reqRow.id,
        status: 'needs_clarification',
        used_fallback: usedFallback,
        parsed,
        orders: [],
      });
    }

    const needsList = [parsed.need_type];
    if (parsed.secondary_need_type && parsed.secondary_need_type !== parsed.need_type) {
      needsList.push(parsed.secondary_need_type);
    }

    const createdOrders = [];
    for (const need of needsList) {
      const units = Math.min(40, Math.max(1, Math.ceil(parsed.people_count / 5)));
      const priorityScore = computePriorityBase(need, parsed.people_count, parsed.vulnerable_groups);

      const { data: orderRow, error: orderErr } = await supabase
        .from('orders')
        .insert({
          request_id: reqRow.id,
          location_id: parsed.location_id,
          need_type: need,
          people_count: parsed.people_count,
          units,
          vulnerable_groups: parsed.vulnerable_groups,
          urgency: parsed.urgency,
          priority_score: priorityScore,
          language: parsed.language,
          status: 'pending',
          is_simulated: input.data.is_simulated,
        })
        .select('*')
        .single();

      if (!orderErr && orderRow) {
        createdOrders.push(orderRow);
        await supabase.from('agent_events').insert({
          agent_name: 'intake',
          order_id: orderRow.id,
          event_type: 'order_created',
          reasoning: `Intake (${usedFallback ? 'rule-based fallback' : 'Gemini'}): parsed ${parsed.language} request as ${need} for ${parsed.people_count} people in ${parsed.location_text ?? parsed.location_id} (priority ${priorityScore}).`,
          is_simulated: input.data.is_simulated,
        });
      }
    }

    return jsonResponse({
      request_id: reqRow.id,
      status: 'parsed',
      used_fallback: usedFallback,
      parsed,
      orders: createdOrders,
    });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Internal error' }, 500);
  }
});

