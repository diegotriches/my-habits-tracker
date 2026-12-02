import { AiError, aiErrorMessage, toAiErrorCode } from '../aiErrors';

describe('aiErrors', () => {
  it('reconhece os códigos da Edge Function; o resto vira unknown', () => {
    expect(toAiErrorCode('quota_exceeded')).toBe('quota_exceeded');
    expect(toAiErrorCode('refused')).toBe('refused');
    expect(toAiErrorCode('outro')).toBe('unknown');
    expect(toAiErrorCode(undefined)).toBe('unknown');
  });

  it('o erro leva a mensagem do código', () => {
    const error = new AiError('quota_exceeded');
    expect(error.code).toBe('quota_exceeded');
    expect(error.message).toBe(aiErrorMessage('quota_exceeded'));
    expect(error.message).toMatch(/limite/);
  });
});
