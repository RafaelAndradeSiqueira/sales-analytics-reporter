export type Language = 'pt' | 'en';

const PORTUGUESE_PATTERN = /[ãõçáéíóúâêô]|\b(qual|quais|quem|quantos|quantas|como|você|cursos?|alunos?|vendas?)\b/i;

export function detectLanguage(text: string, hint?: string): Language {
  const normalizedHint = hint?.toLowerCase().slice(0, 2);
  if (normalizedHint === 'pt' || normalizedHint === 'en') return normalizedHint;
  return PORTUGUESE_PATTERN.test(text) ? 'pt' : 'en';
}
