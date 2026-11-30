export const config = {
  apiKey: process.env.OPENROUTER_API_KEY!,
  httpReferer: '',
  xTitle: 'IA Devs - Sales Analytics Reporter',
  models: [
    'nvidia/nemotron-3-ultra-550b-a55b:free',
  ],
  provider: {
    sort: {
      by: 'throughput',
      partition: 'none',
    },
  },
  temperature: 0.7,
  neo4j: {
    uri: "neo4j://localhost:7687",
    username: "neo4j",
    password: "password",
  },
  maxCorrectionAttempts: 1,
  maxSubQuestions: 3,
  guard: {
    enabled: true,
    model: 'openai/gpt-oss-safeguard-20b',
    temperature: 0,
    reasoningEffort: 'low' as const,
    failMode: 'closed' as 'closed' | 'open',
    maxQuestionLength: 500,
  },
  apiDebug: process.env.API_DEBUG === 'true',
  logLevel: process.env.LOG_LEVEL ?? 'info',
};


export default config
