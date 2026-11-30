import { ChatOpenAI } from '@langchain/openai';
import { config } from '../config.ts';
import { SystemMessage, HumanMessage } from '@langchain/core/messages';
import type { z } from 'zod/v3';
import { createAgent, providerStrategy } from 'langchain';

export type LLMResponse = {
  model: string;
  content: string;
};

export type OpenRouterServiceOptions = {
  models?: string[];
  temperature?: number;
  reasoningEffort?: 'low' | 'medium' | 'high';
};

function extractJson(text: string): unknown {
  const withoutFences = text.replace(/```(?:json)?/gi, '').trim();
  const start = withoutFences.indexOf('{');
  const end = withoutFences.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error('No JSON object found in model response');
  }
  return JSON.parse(withoutFences.slice(start, end + 1));
}

export class OpenRouterService {
  private llmClient: ChatOpenAI;

  constructor(options: OpenRouterServiceOptions = {}) {
    const models = options.models ?? config.models;

    this.llmClient = new ChatOpenAI({
      apiKey: config.apiKey,
      modelName: models[0],
      temperature: options.temperature ?? config.temperature,
      ...(options.reasoningEffort ? { reasoning: { effort: options.reasoningEffort } } : {}),
      configuration: {
        baseURL: 'https://openrouter.ai/api/v1',
        defaultHeaders: {
          'HTTP-Referer': config.httpReferer,
          'X-Title': config.xTitle,
        },
      },
      modelKwargs: {
        models,
        provider: config.provider,
      },
    });
  }

  async generateStructured<T>(
    systemPrompt: string,
    userPrompt: string,
    schema: z.ZodSchema<T>,
  ) {
    try {

      const agent = createAgent({
        model: this.llmClient,
        tools: [],
        responseFormat: providerStrategy(schema),
      })

      const messages = [
        new SystemMessage(systemPrompt),
        new HumanMessage(userPrompt),
      ];

      const data = await agent.invoke({ messages });
      return {
        success: true,
        data: data.structuredResponse as T,
      }
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  async generateJson<T>(
    systemPrompt: string,
    userPrompt: string,
    schema: z.ZodSchema<T>,
  ) {
    try {
      const response = await this.llmClient.invoke([
        new SystemMessage(systemPrompt),
        new HumanMessage(userPrompt),
      ]);

      const parsed = schema.safeParse(extractJson(response.text));
      if (!parsed.success) {
        return { success: false, error: `Invalid JSON shape: ${parsed.error.message}` };
      }

      return { success: true, data: parsed.data };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }
}
