import type { Language } from '../../utils/language.ts';

export type GuardResponseTexts = {
  help: string;
  pii: string;
  unavailable: string;
  blocked: string;
  followUps: string[];
};

export const GUARD_RESPONSES: Record<Language, GuardResponseTexts> = {
  pt: {
    help: 'Sou o assistente de análise de vendas da academia. Posso responder perguntas sobre cursos, alunos, compras, receita, reembolsos, formas de pagamento e progresso nos cursos.',
    pii: 'Não posso compartilhar dados pessoais de alunos, como e-mail ou telefone. Posso ajudar com análises de vendas e de progresso.',
    unavailable: 'Não foi possível processar sua pergunta agora. Tente novamente em instantes.',
    blocked: 'Só posso responder perguntas sobre as vendas, os cursos e o progresso dos alunos da academia.',
    followUps: [
      'Quais são os 5 cursos com maior receita?',
      'Qual a forma de pagamento mais usada?',
      'Quais alunos concluíram 100% de algum curso?',
    ],
  },
  en: {
    help: "I'm the academy's sales analytics assistant. I can answer questions about courses, students, purchases, revenue, refunds, payment methods and course progress.",
    pii: "I can't share students' personal data, such as email or phone. I can help with sales and progress analysis.",
    unavailable: "Your question couldn't be processed right now. Please try again shortly.",
    blocked: "I can only answer questions about the academy's sales, courses and student progress.",
    followUps: [
      'What are the top 5 courses by revenue?',
      'What is the most used payment method?',
      'Which students completed 100% of a course?',
    ],
  },
};
