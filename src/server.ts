import { buildSalesQAGraph } from './graph/factory.ts';
import Fastify from 'fastify';
import { HumanMessage } from '@langchain/core/messages';
import { config } from './config.ts';

export const createServer = () => {
    const app = Fastify({
        logger: { level: config.logLevel },
    });
    const { graph, neo4jService } = buildSalesQAGraph();

    app.addHook('onClose', async () => {
        try {
            await neo4jService.close();
        } catch (error) {
            app.log.error({ err: error }, 'Failed to close Neo4j connection');
        }
    });

    app.post('/sales', {
        schema: {
            body: {
                type: 'object',
                required: ['question'],
                properties: {
                    question: { type: 'string', minLength: 3, maxLength: config.guard.maxQuestionLength },
                },
            }
        }
    }, async function (request, reply) {
        try {
            const { question } = request.body as {
                question: string;
            };

            const startTime = Date.now();
            const response = await graph.invoke({
                messages: [new HumanMessage(question)]
            });
            const durationMs = Date.now() - startTime;

            if (response.guardCategory && response.guardCategory !== 'ALLOWED') {
                request.log.warn(
                    { guardCategory: response.guardCategory, guardReason: response.guardReason },
                    'Question not allowed by guard',
                );
            }

            if (response.error) {
                request.log.error({ graphError: response.error, query: response.query }, 'Sales graph error');
            }

            request.log.info(
                { durationMs, blocked: response.guardBlocked ?? false, isMultiStep: response.isMultiStep ?? false },
                'Sales question processed',
            );

            return {
                answer: response.answer || 'No answer generated',
                followUpQuestions: response.followUpQuestions || [],
                blocked: response.guardBlocked ?? false,
                ...(config.apiDebug
                    ? { query: response.query, error: response.error }
                    : { error: response.error ? 'Could not process this question' : undefined }),
            };
        } catch (error) {
            request.log.error({ err: error }, 'Unhandled error processing sales question');
            return reply.status(500).send({
                error: config.apiDebug && error instanceof Error ? error.message : 'Internal server error',
            });
        }
    });

    return app;
};
