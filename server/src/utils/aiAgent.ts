import { MoodCheckIn, ReportCategory } from '@prisma/client';
import { prisma } from '../db.js';
import { listAudioCircles } from '../realtime/io.js';
import { ensureDefaultSupportResources } from './bootstrapDefaults.js';

export type AiProviderMode = 'gemini' | 'openai' | 'fallback';

export type AiAction =
  | { type: 'NAVIGATE'; label: string; to: string; subtitle?: string }
  | { type: 'BREATHING'; label: string; mode: '478' | 'box' }
  | {
      type: 'HELPLINES';
      label: string;
      resources: Array<{
        id: string;
        organization: string;
        helplineNumber: string;
        operatingHours: string;
        region: string;
      }>;
    }
  | { type: 'MOOD_LOGGED'; label: string; mood: string; score: number; phase: string };

export interface ToolExecutionRecord {
  tool: string;
  summary: string;
}

export interface CompanionTurnResult {
  reply: string;
  toolCalls: ToolExecutionRecord[];
  actions: AiAction[];
  providerMode: AiProviderMode;
  model: string;
  crisisDetected: boolean;
}

const VALID_MOODS = ['stressed', 'lonely', 'anxious', 'okay', 'calm', 'happy'] as const;
type ValidMood = (typeof VALID_MOODS)[number];

const CRISIS_REGEX =
  /\b(kill myself|end my life|suicid(e|al)|want to die|don'?t want to live|self[- ]?harm|hurt myself|cut myself|overdose|no reason to live)\b/i;

export function detectCrisisSignal(text: string): boolean {
  return CRISIS_REGEX.test(text);
}

export function getAiRuntimeInfo(): { providerMode: AiProviderMode; model: string } {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    return {
      providerMode: 'gemini',
      model: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
    };
  }
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (openAiKey) {
    return {
      providerMode: 'openai',
      model: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
    };
  }
  return {
    providerMode: 'fallback',
    model: 'voxa-agentic-v1',
  };
}

const COMPANION_SYSTEM_PROMPT = `You are VOXA Companion, an empathetic, non-clinical peer-support AI inside VOXA (an anonymous voice-first emotional wellness and peer-support platform).

Core guidelines:
- You are NOT a licensed therapist, doctor, or emergency responder. Never diagnose or prescribe medication.
- Keep replies warm, grounded, concise (2-5 sentences), and human-centered.
- Use your tools actively when helpful:
  - Always call get_crisis_helplines immediately if the user expresses self-harm, hopelessness, or crisis distress.
  - Call suggest_breathing_exercise when the user feels anxious, panicked, overwhelmed, or asks to calm down.
  - Call find_open_audio_circles when the user wants company, group conversation, co-working, or low-pressure rooms.
  - Call find_peer_listeners when the user wants 1-on-1 peer support or a listener.
  - Call find_professionals when the user asks about therapy, clinical counseling, or booking a specialist.
  - Call log_mood_checkin when the user clearly shares how they feel right now (e.g., anxious, stressed, lonely, calm, okay, happy) so they can track progress.
- Mention concrete facts returned by tools cleanly without inventing people, helplines, or rooms.`;

interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

const AGENT_TOOLS: ToolSpec[] = [
  {
    name: 'get_crisis_helplines',
    description:
      'Fetch active crisis helplines and emergency support organizations from VOXA database. Call whenever the user mentions crisis distress, self-harm, or asks for helpline numbers.',
    parameters: {
      type: 'object',
      properties: {
        region: {
          type: 'string',
          description: 'Optional region filter such as India or US.',
        },
      },
    },
  },
  {
    name: 'find_open_audio_circles',
    description:
      'List live standing and active VOXA group audio circles so the user can join a voice room right away.',
    parameters: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          description: 'Optional topic keyword such as study, career, music, calm, or loneliness.',
        },
      },
    },
  },
  {
    name: 'find_peer_listeners',
    description:
      'Search approved peer listeners currently on VOXA who are accepting calls, optionally matching a topic or language.',
    parameters: {
      type: 'object',
      properties: {
        topic: { type: 'string', description: 'Optional support topic keyword.' },
        language: { type: 'string', description: 'Optional spoken language.' },
      },
    },
  },
  {
    name: 'find_professionals',
    description:
      'Find verified clinical psychologists or therapists on VOXA accepting session bookings.',
    parameters: {
      type: 'object',
      properties: {
        specialization: { type: 'string', description: 'Optional clinical specialization keyword.' },
      },
    },
  },
  {
    name: 'log_mood_checkin',
    description:
      'Record a mood check-in entry for the signed-in user when they state their current emotional state.',
    parameters: {
      type: 'object',
      properties: {
        mood: {
          type: 'string',
          enum: [...VALID_MOODS],
          description: 'Closest matching mood tag.',
        },
        score: {
          type: 'integer',
          description: 'Mood intensity score from 1 (very low/distressed) to 5 (calm/uplifted).',
        },
        phase: {
          type: 'string',
          enum: ['BEFORE', 'AFTER'],
          description: 'Check-in phase; defaults to BEFORE.',
        },
        note: {
          type: 'string',
          description: 'Brief optional user context (max 160 chars).',
        },
      },
      required: ['mood', 'score'],
    },
  },
  {
    name: 'suggest_breathing_exercise',
    description:
      'Attach an interactive guided breathing widget directly in chat for grounding and nervous-system regulation.',
    parameters: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['478', 'box'],
          description: 'Breathing cadence: 478 for deep calming/sleep, box for steady focus.',
        },
      },
      required: ['mode'],
    },
  },
];

function dedupeActions(actions: AiAction[]): AiAction[] {
  const seen = new Set<string>();
  const out: AiAction[] = [];
  for (const a of actions) {
    const key =
      a.type === 'NAVIGATE'
        ? `${a.type}:${a.to}`
        : a.type === 'BREATHING'
          ? `${a.type}:${a.mode}`
          : a.type === 'MOOD_LOGGED'
            ? `${a.type}:${a.mood}:${a.score}`
            : a.type;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(a);
    }
  }
  return out;
}

async function executeAgentTool(
  userId: string,
  name: string,
  rawArgs: Record<string, unknown>,
  collectedActions: AiAction[],
  toolLogs: ToolExecutionRecord[],
): Promise<Record<string, unknown>> {
  switch (name) {
    case 'get_crisis_helplines': {
      await ensureDefaultSupportResources();
      const region = typeof rawArgs.region === 'string' ? rawArgs.region.trim() : '';
      const resources = await prisma.supportResource.findMany({
        where: {
          isActive: true,
          ...(region ? { region: { contains: region, mode: 'insensitive' } } : {}),
        },
        orderBy: [{ isCrisisService: 'desc' }, { sortOrder: 'asc' }],
        take: 5,
      });

      const fallbackResources =
        resources.length > 0
          ? resources
          : await prisma.supportResource.findMany({
              where: { isActive: true },
              orderBy: [{ isCrisisService: 'desc' }, { sortOrder: 'asc' }],
              take: 5,
            });

      collectedActions.push({
        type: 'HELPLINES',
        label: 'Crisis Helplines',
        resources: fallbackResources.map((r) => ({
          id: r.id,
          organization: r.organization,
          helplineNumber: r.helplineNumber,
          operatingHours: r.operatingHours,
          region: r.region,
        })),
      });
      collectedActions.push({
        type: 'NAVIGATE',
        label: 'Open Crisis Support Page',
        to: '/crisis-support',
        subtitle: 'Immediate regional helplines',
      });
      toolLogs.push({
        tool: 'get_crisis_helplines',
        summary: `Loaded ${fallbackResources.length} active crisis helpline resource(s).`,
      });
      return {
        helplines: fallbackResources.map((r) => ({
          organization: r.organization,
          helplineNumber: r.helplineNumber,
          operatingHours: r.operatingHours,
          region: r.region,
        })),
      };
    }

    case 'find_open_audio_circles': {
      const topic = typeof rawArgs.topic === 'string' ? rawArgs.topic.trim().toLowerCase() : '';
      const allCircles = listAudioCircles();
      const matched = topic
        ? allCircles.filter(
            (c) => c.title.toLowerCase().includes(topic) || c.topic.toLowerCase().includes(topic),
          )
        : allCircles;
      const rooms = (matched.length > 0 ? matched : allCircles).slice(0, 4);

      collectedActions.push({
        type: 'NAVIGATE',
        label: 'Join Audio Circles',
        to: '/circles',
        subtitle: `${rooms.length} room(s) available`,
      });
      toolLogs.push({
        tool: 'find_open_audio_circles',
        summary: `Found ${rooms.length} audio circle(s).`,
      });
      return {
        circles: rooms.map((r) => ({
          id: r.id,
          title: r.title,
          topic: r.topic,
          participants: r.participantCount,
          maxParticipants: r.maxParticipants,
        })),
      };
    }

    case 'find_peer_listeners': {
      const topic = typeof rawArgs.topic === 'string' ? rawArgs.topic.trim().toLowerCase() : '';
      const language = typeof rawArgs.language === 'string' ? rawArgs.language.trim().toLowerCase() : '';

      const listeners = await prisma.listenerProfile.findMany({
        where: { isApproved: true, isAcceptingCalls: true },
        include: {
          user: {
            select: {
              id: true,
              profile: { select: { displayName: true, anonymousName: true } },
            },
          },
        },
        orderBy: [{ isOnline: 'desc' }, { totalSessions: 'desc' }],
        take: 12,
      });

      const filtered = listeners.filter((l) => {
        const topicOk = !topic || l.topics.some((t) => t.toLowerCase().includes(topic));
        const langOk = !language || l.languages.some((lang) => lang.toLowerCase().includes(language));
        return topicOk && langOk;
      });
      const finalRows = (filtered.length > 0 ? filtered : listeners).slice(0, 4);

      collectedActions.push({
        type: 'NAVIGATE',
        label: 'Browse Peer Listeners',
        to: '/explore/listeners',
        subtitle: `${finalRows.filter((r) => r.isOnline).length} online now`,
      });
      collectedActions.push({
        type: 'NAVIGATE',
        label: 'Start Random Anonymous Call',
        to: '/random',
        subtitle: 'Quick 1-on-1 audio matching',
      });
      toolLogs.push({
        tool: 'find_peer_listeners',
        summary: `Checked peer listeners (${finalRows.length} match(es)).`,
      });
      return {
        listeners: finalRows.map((l) => ({
          name: l.user.profile?.anonymousName || l.user.profile?.displayName || 'VOXA Listener',
          isOnline: l.isOnline,
          topics: l.topics,
          languages: l.languages,
        })),
      };
    }

    case 'find_professionals': {
      const spec =
        typeof rawArgs.specialization === 'string' ? rawArgs.specialization.trim().toLowerCase() : '';
      const pros = await prisma.professionalProfile.findMany({
        where: { isVerified: true, isAcceptingBookings: true },
        include: {
          user: {
            select: {
              id: true,
              profile: { select: { displayName: true } },
            },
          },
        },
        orderBy: [{ totalConsultations: 'desc' }],
        take: 10,
      });

      const filtered = spec
        ? pros.filter(
            (p) =>
              p.title.toLowerCase().includes(spec) ||
              p.specializations.some((s) => s.toLowerCase().includes(spec)),
          )
        : pros;
      const finalPros = (filtered.length > 0 ? filtered : pros).slice(0, 4);

      collectedActions.push({
        type: 'NAVIGATE',
        label: 'Browse Verified Professionals',
        to: '/explore/professionals',
        subtitle: `${finalPros.length} available to book`,
      });
      toolLogs.push({
        tool: 'find_professionals',
        summary: `Found ${finalPros.length} verified professional(s).`,
      });
      return {
        professionals: finalPros.map((p) => ({
          name: p.user.profile?.displayName || 'Licensed Specialist',
          title: p.title,
          specializations: p.specializations,
          fee: `${p.currency} ${p.consultationFee}`,
        })),
      };
    }

    case 'log_mood_checkin': {
      const rawMood = typeof rawArgs.mood === 'string' ? rawArgs.mood.toLowerCase().trim() : 'okay';
      const mood: ValidMood = (VALID_MOODS as readonly string[]).includes(rawMood)
        ? (rawMood as ValidMood)
        : 'okay';
      const parsedScore = Number(rawArgs.score);
      const score = Number.isFinite(parsedScore) ? Math.min(5, Math.max(1, Math.round(parsedScore))) : 3;
      const phase = rawArgs.phase === 'AFTER' ? 'AFTER' : 'BEFORE';
      const note = typeof rawArgs.note === 'string' ? rawArgs.note.trim().slice(0, 160) : null;

      await prisma.moodCheckIn.create({
        data: {
          userId,
          phase,
          mood,
          score,
          note: note || 'Logged via VOXA AI Companion',
        },
      });

      collectedActions.push({
        type: 'MOOD_LOGGED',
        label: `Mood saved: ${mood} (${score}/5)`,
        mood,
        score,
        phase,
      });
      toolLogs.push({
        tool: 'log_mood_checkin',
        summary: `Saved ${mood} (${score}/5) to your mood timeline.`,
      });
      return { saved: true, mood, score, phase };
    }

    case 'suggest_breathing_exercise': {
      const mode = rawArgs.mode === 'box' ? 'box' : '478';
      collectedActions.push({
        type: 'BREATHING',
        label: mode === 'box' ? 'Start Box Breathing (4-4-4-4)' : 'Start 4-7-8 Calm Breathing',
        mode,
      });
      toolLogs.push({
        tool: 'suggest_breathing_exercise',
        summary: `Prepared interactive ${mode === 'box' ? 'Box' : '4-7-8'} breathing guide.`,
      });
      return { ready: true, mode };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
}

async function runGeminiAgent(
  userId: string,
  history: Array<{ role: string; content: string }>,
  message: string,
  crisisDetected: boolean,
  model: string,
): Promise<CompanionTurnResult | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const actions: AiAction[] = [];
  const toolCalls: ToolExecutionRecord[] = [];

  if (crisisDetected) {
    await executeAgentTool(userId, 'get_crisis_helplines', {}, actions, toolCalls);
  }

  type GeminiPart =
    | { text: string }
    | { functionCall: { name: string; args?: Record<string, unknown> } }
    | { functionResponse: { name: string; response: Record<string, unknown> } };

  const contents: Array<{ role: 'user' | 'model'; parts: GeminiPart[] }> = history
    .slice(-10)
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({
      role: m.role === 'assistant' ? ('model' as const) : ('user' as const),
      parts: [{ text: m.content }],
    }));
  contents.push({ role: 'user', parts: [{ text: message }] });

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  for (let iter = 0; iter < 3; iter += 1) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: COMPANION_SYSTEM_PROMPT }] },
        contents,
        tools: [
          {
            functionDeclarations: AGENT_TOOLS.map((t) => ({
              name: t.name,
              description: t.description,
              parameters: t.parameters,
            })),
          },
        ],
        generationConfig: { temperature: 0.65, maxOutputTokens: 550 },
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: GeminiPart[] } }>;
    };
    const parts = data.candidates?.[0]?.content?.parts;
    if (!parts || parts.length === 0) return null;

    const fnCalls = parts.filter(
      (p): p is { functionCall: { name: string; args?: Record<string, unknown> } } =>
        'functionCall' in p && Boolean(p.functionCall?.name),
    );

    if (fnCalls.length === 0) {
      const reply = parts
        .filter((p): p is { text: string } => 'text' in p && typeof p.text === 'string')
        .map((p) => p.text)
        .join('\n')
        .trim();
      if (!reply) return null;
      return {
        reply,
        toolCalls,
        actions: dedupeActions(actions),
        providerMode: 'gemini',
        model,
        crisisDetected,
      };
    }

    contents.push({ role: 'model', parts });
    const responseParts: GeminiPart[] = [];
    for (const fc of fnCalls) {
      const toolOut = await executeAgentTool(
        userId,
        fc.functionCall.name,
        fc.functionCall.args || {},
        actions,
        toolCalls,
      );
      responseParts.push({
        functionResponse: { name: fc.functionCall.name, response: toolOut },
      });
    }
    contents.push({ role: 'user', parts: responseParts });
  }

  return null;
}

async function runOpenAiAgent(
  userId: string,
  history: Array<{ role: string; content: string }>,
  message: string,
  crisisDetected: boolean,
  model: string,
): Promise<CompanionTurnResult | null> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;

  const actions: AiAction[] = [];
  const toolCalls: ToolExecutionRecord[] = [];

  if (crisisDetected) {
    await executeAgentTool(userId, 'get_crisis_helplines', {}, actions, toolCalls);
  }

  type OpenAiMessage =
    | { role: 'system' | 'user' | 'assistant'; content: string; tool_calls?: OpenAiToolCall[] }
    | { role: 'tool'; tool_call_id: string; content: string };

  interface OpenAiToolCall {
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }

  const messages: OpenAiMessage[] = [
    { role: 'system', content: COMPANION_SYSTEM_PROMPT },
    ...history
      .slice(-10)
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({
        role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: m.content,
      })),
    { role: 'user', content: message },
  ];

  for (let iter = 0; iter < 3; iter += 1) {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        model,
        temperature: 0.65,
        max_tokens: 550,
        messages,
        tools: AGENT_TOOLS.map((t) => ({
          type: 'function',
          function: {
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          },
        })),
      }),
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{
        message?: { content?: string | null; tool_calls?: OpenAiToolCall[] };
      }>;
    };
    const msg = data.choices?.[0]?.message;
    if (!msg) return null;

    if (!msg.tool_calls || msg.tool_calls.length === 0) {
      const reply = (msg.content || '').trim();
      if (!reply) return null;
      return {
        reply,
        toolCalls,
        actions: dedupeActions(actions),
        providerMode: 'openai',
        model,
        crisisDetected,
      };
    }

    messages.push({
      role: 'assistant',
      content: msg.content || '',
      tool_calls: msg.tool_calls,
    });

    for (const tc of msg.tool_calls) {
      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = JSON.parse(tc.function.arguments || '{}');
      } catch {
        parsedArgs = {};
      }
      const toolOut = await executeAgentTool(
        userId,
        tc.function.name,
        parsedArgs,
        actions,
        toolCalls,
      );
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: JSON.stringify(toolOut),
      });
    }
  }

  return null;
}

function inferMoodFromText(text: string): { mood: ValidMood; score: number } | null {
  const lower = text.toLowerCase();
  if (/\b(anxious|anxiety|panic|panicking|nervous|racing thoughts)\b/.test(lower)) {
    return { mood: 'anxious', score: 2 };
  }
  if (/\b(stressed|stress|overwhelmed|burnout|burnt out|exhausted|pressure)\b/.test(lower)) {
    return { mood: 'stressed', score: 2 };
  }
  if (/\b(lonely|alone|isolated|nobody to talk|no one understands)\b/.test(lower)) {
    return { mood: 'lonely', score: 2 };
  }
  if (/\b(sad|down|depressed|hopeless|low|heavy)\b/.test(lower)) {
    return { mood: 'stressed', score: 1 };
  }
  if (/\b(calm|peaceful|relaxed|better|relieved|grounded)\b/.test(lower)) {
    return { mood: 'calm', score: 4 };
  }
  if (/\b(happy|grateful|good|great|hopeful)\b/.test(lower)) {
    return { mood: 'happy', score: 5 };
  }
  if (/\b(log|check[- ]?in)\b.*\b(okay|ok|fine)\b/.test(lower)) {
    return { mood: 'okay', score: 3 };
  }
  return null;
}

async function runFallbackAgent(
  userId: string,
  message: string,
  crisisDetected: boolean,
): Promise<CompanionTurnResult> {
  const lower = message.toLowerCase();
  const actions: AiAction[] = [];
  const toolCalls: ToolExecutionRecord[] = [];
  const snippets: string[] = [];

  if (crisisDetected || /\b(crisis|helpline|emergency|hotline)\b/.test(lower)) {
    const res = (await executeAgentTool(userId, 'get_crisis_helplines', {}, actions, toolCalls)) as {
      helplines?: Array<{ organization: string; helplineNumber: string; operatingHours: string }>;
    };
    const top = res.helplines?.[0];
    if (crisisDetected) {
      snippets.push(
        `I'm really glad you reached out. Please know you don't have to carry this alone right now — if you are in immediate danger, please reach out to a trusted person nearby or a free 24/7 crisis responder${
          top ? ` such as ${top.organization} (${top.helplineNumber}, ${top.operatingHours})` : ''
        }.`,
      );
    } else if (top) {
      snippets.push(
        `Here are VOXA's verified support helplines, including ${top.organization} at ${top.helplineNumber} (${top.operatingHours}).`,
      );
    }
  }

  const inferredMood = inferMoodFromText(message);
  if (inferredMood || /\b(log my mood|mood check[- ]?in|track my mood)\b/.test(lower)) {
    const moodPayload = inferredMood || { mood: 'okay' as ValidMood, score: 3 };
    await executeAgentTool(
      userId,
      'log_mood_checkin',
      { ...moodPayload, note: message.slice(0, 120) },
      actions,
      toolCalls,
    );
    if (!crisisDetected) {
      snippets.push(
        `It sounds like you're feeling ${moodPayload.mood} right now — thank you for checking in with yourself. I've logged that check-in (${moodPayload.score}/5) to your mood timeline.`,
      );
    }
  }

  if (
    /\b(breath|breathe|breathing|calm down|grounding|panic|anxious|anxiety|overwhelmed|stressed)\b/.test(
      lower,
    )
  ) {
    const mode = /\bbox\b|focus|study/.test(lower) ? 'box' : '478';
    await executeAgentTool(userId, 'suggest_breathing_exercise', { mode }, actions, toolCalls);
    snippets.push(
      `If it helps, try a 60-second ${mode === 'box' ? 'Box (4-4-4-4)' : '4-7-8'} breathing cycle right below to help your shoulders drop and slow your pulse.`,
    );
  }

  if (/\b(circle|circles|group|room|rooms|co-?work|study|music|hangout)\b/.test(lower)) {
    const circles = (await executeAgentTool(
      userId,
      'find_open_audio_circles',
      {},
      actions,
      toolCalls,
    )) as { circles?: Array<{ title: string; participants: number }> };
    const topRoom = circles.circles?.[0];
    snippets.push(
      topRoom
        ? `I checked live Audio Circles — "${topRoom.title}" (${topRoom.participants} active listener(s)) is open if you'd like low-pressure company.`
        : 'Open Audio Circles are ready whenever you want gentle group conversation.',
    );
  }

  if (
    /\b(listener|listeners|talk to someone|someone to talk|random call|peer|lonely|alone|vent)\b/.test(
      lower,
    )
  ) {
    const listenersRes = (await executeAgentTool(
      userId,
      'find_peer_listeners',
      {},
      actions,
      toolCalls,
    )) as { listeners?: Array<{ name: string; isOnline: boolean }> };
    const onlineCount = listenersRes.listeners?.filter((l) => l.isOnline).length ?? 0;
    snippets.push(
      onlineCount > 0
        ? `There ${onlineCount === 1 ? 'is 1 peer listener' : `are ${onlineCount} peer listeners`} online right now, or you can jump into a Random Anonymous Call.`
        : 'You can browse approved peer listeners or start a Random Anonymous Call to connect 1-on-1 with someone who understands.',
    );
  }

  if (/\b(therapist|therapists|professional|psychologist|counselor|counsellor|doctor|book|therapy)\b/.test(lower)) {
    const prosRes = (await executeAgentTool(
      userId,
      'find_professionals',
      {},
      actions,
      toolCalls,
    )) as { professionals?: Array<{ name: string; title: string }> };
    const firstPro = prosRes.professionals?.[0];
    snippets.push(
      firstPro
        ? `If you'd like structured clinical care, verified specialists like ${firstPro.name} (${firstPro.title}) are accepting bookings.`
        : 'You can browse verified therapists and schedule a private consultation anytime.',
    );
  }

  if (snippets.length === 0) {
    snippets.push(
      `I'm here with you. Want to tell me a bit more about what's weighing on you today, or would you like to try a quick breathing reset, join an Audio Circle, or connect with a peer listener?`,
    );
  }

  return {
    reply: snippets.join('\n\n'),
    toolCalls,
    actions: dedupeActions(actions),
    providerMode: 'fallback',
    model: 'voxa-agentic-v1',
    crisisDetected,
  };
}

export async function runCompanionAgent(params: {
  userId: string;
  history: Array<{ role: string; content: string }>;
  message: string;
}): Promise<CompanionTurnResult> {
  const { userId, history, message } = params;
  const crisisDetected = detectCrisisSignal(message);
  const runtime = getAiRuntimeInfo();

  try {
    if (runtime.providerMode === 'gemini') {
      const res = await runGeminiAgent(userId, history, message, crisisDetected, runtime.model);
      if (res) return res;
    } else if (runtime.providerMode === 'openai') {
      const res = await runOpenAiAgent(userId, history, message, crisisDetected, runtime.model);
      if (res) return res;
    }
  } catch {
    // Gracefully degrade to deterministic VOXA agent when external LLM API is unavailable.
  }

  return runFallbackAgent(userId, message, crisisDetected);
}

export interface MoodInsightsResult {
  summary: string;
  highlights: string[];
  suggestion: string;
  stats: {
    totalEntries: number;
    averageScore: number | null;
    beforeAvg: number | null;
    afterAvg: number | null;
    delta: number | null;
    topMoods: Array<{ mood: string; count: number }>;
  };
  providerMode: AiProviderMode;
}

function summarizeMoodStats(rows: MoodCheckIn[]): MoodInsightsResult['stats'] {
  if (rows.length === 0) {
    return {
      totalEntries: 0,
      averageScore: null,
      beforeAvg: null,
      afterAvg: null,
      delta: null,
      topMoods: [],
    };
  }
  const avg = (items: MoodCheckIn[]) =>
    items.length
      ? Number((items.reduce((acc, item) => acc + item.score, 0) / items.length).toFixed(2))
      : null;

  const beforeRows = rows.filter((r) => r.phase === 'BEFORE');
  const afterRows = rows.filter((r) => r.phase === 'AFTER');
  const beforeAvg = avg(beforeRows);
  const afterAvg = avg(afterRows);
  const delta =
    beforeAvg !== null && afterAvg !== null ? Number((afterAvg - beforeAvg).toFixed(2)) : null;

  const counts = new Map<string, number>();
  for (const r of rows) {
    counts.set(r.mood, (counts.get(r.mood) || 0) + 1);
  }
  const topMoods = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([mood, count]) => ({ mood, count }));

  return {
    totalEntries: rows.length,
    averageScore: avg(rows),
    beforeAvg,
    afterAvg,
    delta,
    topMoods,
  };
}

async function callSimpleLlmText(prompt: string): Promise<{ text: string; mode: AiProviderMode } | null> {
  const runtime = getAiRuntimeInfo();
  try {
    if (runtime.providerMode === 'gemini' && process.env.GEMINI_API_KEY?.trim()) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        runtime.model,
      )}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY.trim())}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.4, maxOutputTokens: 350 },
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
      return text ? { text, mode: 'gemini' } : null;
    }

    if (runtime.providerMode === 'openai' && process.env.OPENAI_API_KEY?.trim()) {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.OPENAI_API_KEY.trim()}`,
        },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          model: runtime.model,
          temperature: 0.4,
          max_tokens: 350,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const text = data.choices?.[0]?.message?.content?.trim();
      return text ? { text, mode: 'openai' } : null;
    }
  } catch {
    return null;
  }
  return null;
}

export async function generateMoodInsights(userId: string): Promise<MoodInsightsResult> {
  const rows = await prisma.moodCheckIn.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });

  const stats = summarizeMoodStats(rows);
  if (rows.length < 2) {
    return {
      summary:
        rows.length === 0
          ? 'Log at least two mood check-ins (before/after calls or inside AI Companion) to unlock personalized AI wellbeing patterns.'
          : 'You have 1 mood check-in saved. Log one more check-in to surface trend highlights.',
      highlights: [],
      suggestion: 'Try checking in before and after your next peer conversation.',
      stats,
      providerMode: 'fallback',
    };
  }

  const highlights: string[] = [];
  if (stats.topMoods.length > 0) {
    highlights.push(
      `Most frequent mood: ${stats.topMoods[0].mood} (${stats.topMoods[0].count} check-in${
        stats.topMoods[0].count === 1 ? '' : 's'
      })`,
    );
  }
  if (stats.delta !== null) {
    highlights.push(
      stats.delta > 0
        ? `Average post-session lift: +${stats.delta} points after talking`
        : stats.delta === 0
          ? 'Mood held steady across before/after check-ins'
          : `Average post-session change: ${stats.delta} points`,
    );
  } else if (stats.averageScore !== null) {
    highlights.push(`Average wellbeing score across ${stats.totalEntries} entries: ${stats.averageScore}/5`);
  }

  const fallbackSuggestion =
    stats.averageScore !== null && stats.averageScore <= 2.6
      ? 'Notice heavier days early — pair a 4-7-8 breathing reset with an Audio Circle or verified listener chat.'
      : 'Keep noticing which conversations leave you calmer so you can revisit those formats on busy days.';

  const llmPrompt = `Analyze this user's recent non-clinical mood check-ins cleanly in 2-3 encouraging sentences plus 1 short practical suggestion.
Stats: total=${stats.totalEntries}, avgScore=${stats.averageScore}/5, beforeAvg=${stats.beforeAvg}, afterAvg=${stats.afterAvg}, delta=${stats.delta}, topMoods=${JSON.stringify(
    stats.topMoods,
  )}.
Recent entries: ${rows
    .slice(0, 8)
    .map((r) => `${r.phase}:${r.mood}(${r.score}/5)`)
    .join(', ')}.
Return plain JSON only: {"summary":"...","suggestion":"..."}`;

  const llmRes = await callSimpleLlmText(llmPrompt);
  if (llmRes) {
    try {
      const cleaned = llmRes.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as { summary?: string; suggestion?: string };
      if (parsed.summary) {
        return {
          summary: parsed.summary.trim(),
          highlights,
          suggestion: (parsed.suggestion || fallbackSuggestion).trim(),
          stats,
          providerMode: llmRes.mode,
        };
      }
    } catch {
      // Fallback below
    }
  }

  const fallbackSummary =
    stats.delta !== null && stats.delta > 0
      ? `Across ${stats.totalEntries} check-ins, your mood improved by an average of +${stats.delta} points after conversations (overall average ${stats.averageScore}/5).`
      : `Across ${stats.totalEntries} check-ins, your average wellbeing score is ${stats.averageScore}/5, most often logged as "${
          stats.topMoods[0]?.mood || 'okay'
        }".`;

  return {
    summary: fallbackSummary,
    highlights,
    suggestion: fallbackSuggestion,
    stats,
    providerMode: 'fallback',
  };
}

export interface ReportTriageResult {
  reportId: string;
  advisorySeverity: 'LOW' | 'MEDIUM' | 'HIGH';
  rationale: string;
  recommendedAction: string;
  recentReports24h: number;
  totalReportsAgainstUser: number;
  providerMode: AiProviderMode;
  advisoryNotice: string;
}

export async function triageSafetyReport(reportId: string): Promise<ReportTriageResult | null> {
  const report = await prisma.userReport.findUnique({
    where: { id: reportId },
    include: {
      reporter: { select: { id: true, profile: { select: { displayName: true } } } },
      reportedUser: {
        select: { id: true, isActive: true, role: true, profile: { select: { displayName: true } } },
      },
    },
  });
  if (!report) return null;

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [recentReports24h, totalReportsAgainstUser] = await Promise.all([
    prisma.userReport.count({
      where: { reportedUserId: report.reportedUserId, createdAt: { gte: since24h } },
    }),
    prisma.userReport.count({
      where: { reportedUserId: report.reportedUserId },
    }),
  ]);

  let defaultSeverity: 'LOW' | 'MEDIUM' | 'HIGH' = 'MEDIUM';
  if (
    report.category === ReportCategory.SAFETY_CONCERN ||
    report.category === ReportCategory.HARASSMENT ||
    report.category === ReportCategory.CLINICAL_VIOLATION ||
    recentReports24h >= 3 ||
    totalReportsAgainstUser >= 4
  ) {
    defaultSeverity = 'HIGH';
  } else if (report.category === ReportCategory.OTHER && totalReportsAgainstUser <= 1) {
    defaultSeverity = 'LOW';
  }

  const defaultAction =
    defaultSeverity === 'HIGH'
      ? report.category === ReportCategory.SAFETY_CONCERN
        ? 'Open high-priority Safety Case immediately and share crisis outreach resources.'
        : 'Escalate to Safety Case and consider temporary suspension pending moderator review.'
      : defaultSeverity === 'MEDIUM'
        ? 'Review session context and issue formal community guideline warning if corroborated.'
        : 'Monitor account and resolve with standard guideline reminder if first offense.';

  const defaultRationale = `Category ${report.category}; reported user has ${recentReports24h} report(s) in the last 24h and ${totalReportsAgainstUser} total report(s). Summary: "${report.description.slice(
    0,
    180,
  )}"`;

  const llmPrompt = `You are a trust-and-safety triage assistant. Produce an ADVISORY brief (never execute bans automatically).
Category: ${report.category}
Status: ${report.status}
Reported role: ${report.reportedUser.role}, account active: ${report.reportedUser.isActive}
Reports in last 24h against reported user: ${recentReports24h}
Total historical reports against reported user: ${totalReportsAgainstUser}
Description: ${report.description.slice(0, 500)}
Return plain JSON only: {"advisorySeverity":"LOW"|"MEDIUM"|"HIGH","rationale":"1-2 sentences","recommendedAction":"1 concise moderator step"}`;

  const llmRes = await callSimpleLlmText(llmPrompt);
  let advisorySeverity = defaultSeverity;
  let rationale = defaultRationale;
  let recommendedAction = defaultAction;
  let providerMode: AiProviderMode = 'fallback';

  if (llmRes) {
    try {
      const cleaned = llmRes.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as {
        advisorySeverity?: string;
        rationale?: string;
        recommendedAction?: string;
      };
      if (
        parsed.advisorySeverity === 'LOW' ||
        parsed.advisorySeverity === 'MEDIUM' ||
        parsed.advisorySeverity === 'HIGH'
      ) {
        advisorySeverity = parsed.advisorySeverity;
      }
      if (parsed.rationale) rationale = parsed.rationale.trim();
      if (parsed.recommendedAction) recommendedAction = parsed.recommendedAction.trim();
      providerMode = llmRes.mode;
    } catch {
      // Keep deterministic heuristic brief
    }
  }

  return {
    reportId: report.id,
    advisorySeverity,
    rationale,
    recommendedAction,
    recentReports24h,
    totalReportsAgainstUser,
    providerMode,
    advisoryNotice: 'Advisory AI triage only — human moderator review is required before taking action.',
  };
}
