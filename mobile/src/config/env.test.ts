import { isApiBaseUrl } from '@/config/env';

describe('isApiBaseUrl', () => {
  it('accepts the local development default', () => {
    expect(isApiBaseUrl('http://127.0.0.1:9010/api/v1')).toBe(true);
  });

  it('accepts the same-origin deploy path', () => {
    expect(isApiBaseUrl('/snk-onchain-agent/api/v1')).toBe(true);
  });

  it('rejects empty or relative values', () => {
    expect(isApiBaseUrl('')).toBe(false);
    expect(isApiBaseUrl('api/v1')).toBe(false);
  });
});
