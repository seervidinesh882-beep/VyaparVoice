import test from 'node:test';
import assert from 'node:assert/strict';
import { interpretWithSarvam, transcribeWithSarvam } from '../voice.js';

const originalFetch = globalThis.fetch;
const originalKey = process.env.SARVAM_API_KEY;

test('Sarvam interpretation uses server-side auth and requests JSON transaction extraction', async () => {
  process.env.SARVAM_API_KEY = 'test-key-not-real';
  let seen;
  globalThis.fetch = async (url, options) => {
    seen = { url, options, body: JSON.parse(options.body) };
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      is_business_transaction: true,
      kind: 'payment',
      account_name: 'Mohan',
      amount: 200,
      description: 'Payment received',
      confidence: 0.91,
      missing_fields: [],
      clarification_question: '',
    }) } }] });
  };
  try {
    const result = await interpretWithSarvam('Mohan ne 200 de diye', [{ name: 'Mohan' }]);
    assert.equal(seen.url, 'https://api.sarvam.ai/v1/chat/completions');
    assert.equal(seen.options.headers['api-subscription-key'], 'test-key-not-real');
    assert.equal(seen.body.response_format.type, 'json_object');
    assert.equal(result.draft.kind, 'payment');
    assert.equal(result.draft.status, 'pending');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});

test('Sarvam transcription uploads the recorded audio as multipart form data', async () => {
  process.env.SARVAM_API_KEY = 'test-key-not-real';
  let seen;
  globalThis.fetch = async (url, options) => {
    seen = { url, options };
    return Response.json({ transcript: 'ಮೋಹನ್ 200 ಕೊಟ್ಟರು', language_code: 'kn-IN' });
  };
  try {
    const audio = Buffer.from('fake-audio-content');
    const result = await transcribeWithSarvam(audio, 'audio/webm');
    assert.equal(seen.url, 'https://api.sarvam.ai/speech-to-text');
    assert.equal(seen.options.headers['api-subscription-key'], 'test-key-not-real');
    assert.equal(seen.options.body.get('model'), 'saaras:v4');
    assert.equal(seen.options.body.get('mode'), 'codemix');
    assert.equal(seen.options.body.get('language_code'), 'unknown');
    assert.equal(result.language_code, 'kn-IN');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
    else process.env.SARVAM_API_KEY = originalKey;
  }
});
