import { afterEach, describe, expect, it } from 'vitest';
import api from './api';
import { rawMessage } from './server-says';

/** The server answers in English. The reader gets the sentence in their language; code still finds the first one. */
function refuse(message: unknown, status = 409) {
  return () => Promise.reject({ response: { status, data: { message, statusCode: status } }, config: {}, isAxiosError: true });
}

describe('what the server says, in the language of the reader', () => {
  afterEach(() => {
    document.documentElement.lang = 'en';
  });

  it('says a known sentence in French and keeps the first one for the code', async () => {
    document.documentElement.lang = 'fr';
    const err = await api.post('/cars', {}, { adapter: refuse('A vehicle with this license plate already exists in your fleet') }).catch((e) => e);
    expect(err.response.data.message).toBe('Vous avez déjà une voiture avec cette plaque.');
    expect(rawMessage(err)).toBe('A vehicle with this license plate already exists in your fleet');
  });

  it('says it in Arabic too', async () => {
    document.documentElement.lang = 'ar';
    const err = await api.post('/cars', {}, { adapter: refuse('A vehicle with this license plate already exists in your fleet') }).catch((e) => e);
    expect(err.response.data.message).toMatch(/[\u0600-\u06FF]/);
  });

  it('changes nothing in English, and nothing when the sentence is not known', async () => {
    const en = await api.post('/cars', {}, { adapter: refuse('A vehicle with this license plate already exists in your fleet') }).catch((e) => e);
    expect(en.response.data.message).toBe('A vehicle with this license plate already exists in your fleet');
    document.documentElement.lang = 'fr';
    const other = await api.post('/cars', {}, { adapter: refuse('zz-unknown-sentence-zz') }).catch((e) => e);
    expect(other.response.data.message).toBe('zz-unknown-sentence-zz');
    expect(rawMessage(other)).toBe('zz-unknown-sentence-zz');
  });
});
