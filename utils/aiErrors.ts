// utils/aiErrors.ts
//
// Erros das funções de IA. Os códigos vêm da Edge Function `ai-assistant`
// (campo `code` do corpo da resposta de erro); 'offline' e 'unknown' são do
// próprio app.

export type AiErrorCode =
  | 'quota_exceeded'
  | 'refused'
  | 'invalid_input'
  | 'ai_unavailable'
  | 'not_configured'
  | 'offline'
  | 'unknown';

const KNOWN: AiErrorCode[] = [
  'quota_exceeded',
  'refused',
  'invalid_input',
  'ai_unavailable',
  'not_configured',
  'offline',
  'unknown',
];

/** Código conhecido a partir do valor recebido (qualquer outro vira 'unknown'). */
export function toAiErrorCode(value: unknown): AiErrorCode {
  return KNOWN.includes(value as AiErrorCode) ? (value as AiErrorCode) : 'unknown';
}

/** Mensagem para o usuário. */
export function aiErrorMessage(code: AiErrorCode): string {
  switch (code) {
    case 'quota_exceeded':
      return 'Você chegou ao limite de pedidos à IA por hoje. Tente de novo amanhã.';
    case 'refused':
      return 'A IA não conseguiu responder a este pedido. Tente escrever de outro jeito.';
    case 'invalid_input':
      return 'Não deu para enviar este pedido. Confira o texto e tente de novo.';
    case 'not_configured':
      return 'A IA ainda não está configurada no servidor.';
    case 'offline':
      return 'Sem conexão. A IA precisa de internet — tente de novo quando estiver online.';
    case 'ai_unavailable':
    case 'unknown':
      return 'A IA não respondeu agora. Tente de novo em alguns minutos.';
  }
}

export class AiError extends Error {
  constructor(public readonly code: AiErrorCode) {
    super(aiErrorMessage(code));
    this.name = 'AiError';
  }
}
