import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { randomUUID } from 'node:crypto';
import { TRANSACTION_TYPES, toCents, fromCents, customerBalanceCents, summarizeTransactions, customerLedger } from './accounting.js';
import { getDataFilePath, readData, updateData, resetDemoData } from './store.js';
import { interpretWithSarvam, isSarvamConfigured, transcribeWithSarvam } from './voice.js';
import { attachVoiceCustomerMatch, mergeCustomerAccounts, resolveCustomerName } from './customer-matching.js';

dotenv.config();
const app = express();
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((item) => item.trim());
app.use(cors({ origin(origin, callback) {
  if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
  return callback(new Error('This origin is not allowed by the local development API.'));
} }));
app.use(express.json({ limit: '256kb' }));
const audioBodyParser = express.raw({ type: (req) => {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  return contentType.startsWith('audio/') || contentType.startsWith('application/octet-stream');
}, limit: '8mb' });

function apiError(res, status, code, message) {
  return res.status(status).json({ error: message, code });
}

function publicCustomer(customer, transactions) {
  return { ...customer, balance: fromCents(customerBalanceCents(customer, transactions)) };
}

app.get('/api/health', async (_req, res) => {
  try {
    const store = await readData();
    res.json({
      ok: true,
      service: 'VyaparVoice API',
      database: false,
      aiConfigured: isSarvamConfigured(),
      aiProvider: 'sarvam',
      persistence: 'local-json',
      dataFile: process.env.NODE_ENV === 'development' ? getDataFilePath() : undefined,
      customers: store.customers.length,
      transactions: store.transactions.length,
      note: 'Local development storage is active. Cloud database and authentication are not configured.',
    });
  } catch (error) {
    res.status(500).json({ ok: false, service: 'VyaparVoice API', error: error.message });
  }
});


app.get('/api/voice/status', (_req, res) => {
  res.json({
    configured: isSarvamConfigured(),
    provider: 'Sarvam AI',
    speechModel: process.env.SARVAM_STT_MODEL || 'saaras:v4',
    speechMode: process.env.SARVAM_STT_MODE || 'codemix',
    interpretationModel: process.env.SARVAM_CHAT_MODEL || 'sarvam-105b-conversations',
    supportedLanguages: ['Hindi', 'Kannada', 'English', 'Hinglish', 'code-mixed speech'],
    maximumClipSeconds: 30,
    note: isSarvamConfigured()
      ? 'Voice AI is configured. Recordings are sent to Sarvam for transcription and interpretation.'
      : 'Add SARVAM_API_KEY to the backend .env file to enable live voice AI.',
  });
});

app.post('/api/voice/interpret', async (req, res) => {
  const transcript = typeof req.body?.transcript === 'string' ? req.body.transcript.trim() : '';
  if (!transcript || transcript.length > 1200) return apiError(res, 400, 'INVALID_TRANSCRIPT', 'Transcript must contain between 1 and 1,200 characters.');
  try {
    const store = await readData();
    const interpretation = attachVoiceCustomerMatch(await interpretWithSarvam(transcript, store.customers), store.customers);
    res.json({ transcript, languageCode: 'text-input', ...interpretation, provider: 'sarvam' });
  } catch (error) {
    console.error('Voice interpretation failed:', error.message);
    apiError(res, error.status || 502, error.code || 'VOICE_AI_FAILED', error.code === 'AI_NOT_CONFIGURED' ? error.message : 'Voice AI could not interpret this entry. Check the API key and try again.');
  }
});

app.post('/api/voice/understand', audioBodyParser, async (req, res) => {
  if (!isSarvamConfigured()) return apiError(res, 503, 'AI_NOT_CONFIGURED', 'Add SARVAM_API_KEY to the backend .env file and restart the API to enable multilingual voice AI.');
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) return apiError(res, 400, 'AUDIO_REQUIRED', 'No audio recording was received. Please record again.');
  if (req.body.length > 8 * 1024 * 1024) return apiError(res, 413, 'AUDIO_TOO_LARGE', 'The recording is too large. Keep voice clips short and under 8 MB.');
  const mimeType = String(req.headers['content-type'] || 'audio/webm').split(';')[0];
  if (!mimeType.startsWith('audio/') && mimeType !== 'application/octet-stream') return apiError(res, 415, 'UNSUPPORTED_AUDIO', 'Please send a supported audio recording.');
  try {
    const speech = await transcribeWithSarvam(req.body, mimeType);
    const transcript = typeof speech.transcript === 'string' ? speech.transcript.trim() : '';
    if (!transcript) return apiError(res, 422, 'EMPTY_TRANSCRIPT', 'No clear speech was detected. Please try recording again in a quieter place.');
    const store = await readData();
    const interpretation = attachVoiceCustomerMatch(await interpretWithSarvam(transcript, store.customers), store.customers);
    res.json({
      transcript,
      languageCode: speech.language_code || 'unknown',
      languageProbability: Number.isFinite(Number(speech.language_probability)) ? Number(speech.language_probability) : null,
      speechRequestId: speech.request_id || null,
      ...interpretation,
      provider: 'sarvam',
    });
  } catch (error) {
    console.error('Voice understanding failed:', error.message);
    apiError(res, error.status || 502, error.code || 'VOICE_AI_FAILED', error.code === 'AI_NOT_CONFIGURED' ? error.message : 'Voice AI could not process this recording. Check your API key, connection and audio, then try again.');
  }
});

app.get('/api/bootstrap', async (_req, res) => {
  try {
    const store = await readData();
    res.json({
      shop: store.shop,
      customers: store.customers.map((customer) => publicCustomer(customer, store.transactions)),
      transactions: [...store.transactions].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
      summary: summarizeTransactions(store.transactions),
      storage: 'local-json',
    });
  } catch (error) {
    apiError(res, 500, 'STORE_READ_FAILED', error.message);
  }
});

app.get('/api/transactions', async (req, res) => {
  try {
    const store = await readData();
    let rows = store.transactions;
    if (req.query.status) rows = rows.filter((row) => row.status === req.query.status);
    if (req.query.kind) rows = rows.filter((row) => row.kind === req.query.kind);
    if (req.query.customerId) rows = rows.filter((row) => row.customerId === req.query.customerId);
    res.json(rows.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
  } catch (error) {
    apiError(res, 500, 'STORE_READ_FAILED', error.message);
  }
});

app.post('/api/transactions', async (req, res) => {
  const { name, amount, kind, note = '', status = 'posted', source = 'manual', idempotencyKey } = req.body ?? {};
  const cleanName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  if (!cleanName || cleanName.length > 100) return apiError(res, 400, 'INVALID_NAME', 'Enter a name between 1 and 100 characters.');
  if (!TRANSACTION_TYPES.includes(kind)) return apiError(res, 400, 'INVALID_TYPE', 'Choose a supported transaction type.');
  if (!['posted', 'pending'].includes(status)) return apiError(res, 400, 'INVALID_STATUS', 'New transactions must be posted or pending.');
  if (!['manual', 'voice', 'import'].includes(source)) return apiError(res, 400, 'INVALID_SOURCE', 'Unsupported transaction source.');
  let amountCents;
  try { amountCents = toCents(amount); } catch { return apiError(res, 400, 'INVALID_AMOUNT', 'Enter an amount greater than zero.'); }
  if (amountCents > 100_000_000_00) return apiError(res, 400, 'AMOUNT_TOO_LARGE', 'The amount exceeds the allowed limit.');
  if (typeof note !== 'string' || note.length > 300) return apiError(res, 400, 'INVALID_NOTE', 'Description must be 300 characters or fewer.');
  const requestKey = typeof idempotencyKey === 'string' && idempotencyKey.trim() ? idempotencyKey.trim().slice(0, 120) : randomUUID();

  try {
    const result = await updateData((store) => {
      const existing = store.transactions.find((item) => item.idempotencyKey === requestKey);
      if (existing) return { duplicate: true, transaction: existing };
      let customer = null;
      let transactionName = cleanName;
      if (kind === 'credit' || kind === 'payment') {
        const match = resolveCustomerName(cleanName, store.customers);
        if (match.status === 'ambiguous') return { error: 'CUSTOMER_AMBIGUOUS', candidates: match.candidates.map((item) => item.name) };
        customer = match.customer;
        if (customer) transactionName = customer.name;
        if (!customer && source === 'voice') return { error: 'CUSTOMER_NOT_FOUND' };
        if (!customer && status === 'posted' && source === 'manual') {
          customer = { id: randomUUID(), name: cleanName, phone: '', openingBalance: 0, createdAt: new Date().toISOString(), aliases: [] };
          store.customers.push(customer);
        }
      }
      const now = new Date().toISOString();
      const transaction = {
        id: randomUUID(), customerId: customer?.id ?? null, name: transactionName,
        amount: fromCents(amountCents), kind, description: note.trim(), status,
        source, idempotencyKey: requestKey, createdAt: now, updatedAt: now,
      };
      store.transactions.push(transaction);
      store.auditLog.push({ id: randomUUID(), action: 'transaction_created', transactionId: transaction.id, at: now, details: { status, source } });
      return { duplicate: false, transaction };
    });
    if (result.duplicate) return res.status(200).json({ ...result.transaction, duplicate: true });
    if (result.error === 'CUSTOMER_AMBIGUOUS') return res.status(409).json({ error: `Multiple customers match this name: ${(result.candidates || []).join(', ')}. Select the correct customer first.`, code: result.error, candidates: result.candidates });
    if (result.error === 'CUSTOMER_NOT_FOUND') return apiError(res, 409, 'CUSTOMER_NOT_FOUND', 'This voice entry does not match an existing customer. Add the customer first, then record it again.');
    res.status(201).json(result.transaction);
  } catch (error) {
    apiError(res, 500, 'TRANSACTION_SAVE_FAILED', error.message);
  }
});

app.patch('/api/transactions/:id/confirm', async (req, res) => {
  try {
    const result = await updateData((store) => {
      const transaction = store.transactions.find((item) => item.id === req.params.id);
      if (!transaction) return { error: 'NOT_FOUND' };
      if (transaction.status !== 'pending') return { error: 'NOT_PENDING', transaction };
      if (transaction.kind === 'credit' || transaction.kind === 'payment') {
        let customer = transaction.customerId
          ? store.customers.find((item) => item.id === transaction.customerId)
          : null;
        if (!customer) {
          const match = resolveCustomerName(transaction.name, store.customers);
          if (match.status === 'ambiguous') return { error: 'CUSTOMER_AMBIGUOUS', candidates: match.candidates.map((item) => item.name) };
          if (match.status === 'unmatched') return { error: 'CUSTOMER_NOT_FOUND' };
          customer = match.customer;
        }
        transaction.customerId = customer.id;
        transaction.name = customer.name;
      }
      transaction.status = 'posted';
      transaction.updatedAt = new Date().toISOString();
      store.auditLog.push({ id: randomUUID(), action: 'transaction_confirmed', transactionId: transaction.id, at: transaction.updatedAt });
      return { transaction };
    });
    if (result.error === 'NOT_FOUND') return apiError(res, 404, 'NOT_FOUND', 'Transaction not found.');
    if (result.error === 'NOT_PENDING') return apiError(res, 409, 'NOT_PENDING', 'Only pending transactions can be confirmed.');
    if (result.error === 'CUSTOMER_AMBIGUOUS') return res.status(409).json({ error: `Multiple customers match this name: ${(result.candidates || []).join(', ')}. Choose the correct customer and try again.`, code: result.error, candidates: result.candidates });
    if (result.error === 'CUSTOMER_NOT_FOUND') return apiError(res, 409, 'CUSTOMER_NOT_FOUND', 'No matching customer exists. Add the customer first; this draft has not been posted.');
    res.json(result.transaction);
  } catch (error) {
    apiError(res, 500, 'TRANSACTION_UPDATE_FAILED', error.message);
  }
});

app.post('/api/transactions/:id/void', async (req, res) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : 'Voided by shop owner';
  try {
    const result = await updateData((store) => {
      const transaction = store.transactions.find((item) => item.id === req.params.id);
      if (!transaction) return { error: 'NOT_FOUND' };
      if (transaction.status === 'void') return { error: 'ALREADY_VOID', transaction };
      transaction.status = 'void';
      transaction.updatedAt = new Date().toISOString();
      transaction.voidReason = reason || 'Voided by shop owner';
      store.auditLog.push({ id: randomUUID(), action: 'transaction_voided', transactionId: transaction.id, at: transaction.updatedAt, details: { reason: transaction.voidReason } });
      return { transaction };
    });
    if (result.error === 'NOT_FOUND') return apiError(res, 404, 'NOT_FOUND', 'Transaction not found.');
    if (result.error === 'ALREADY_VOID') return apiError(res, 409, 'ALREADY_VOID', 'This transaction has already been voided.');
    res.json(result.transaction);
  } catch (error) {
    apiError(res, 500, 'TRANSACTION_VOID_FAILED', error.message);
  }
});

app.get('/api/customers', async (_req, res) => {
  try {
    const store = await readData();
    res.json(store.customers.map((customer) => publicCustomer(customer, store.transactions)).sort((a, b) => a.name.localeCompare(b.name)));
  } catch (error) {
    apiError(res, 500, 'STORE_READ_FAILED', error.message);
  }
});

app.post('/api/customers', async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim().replace(/\s+/g, ' ') : '';
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 30) : '';
  const openingBalance = req.body?.openingBalance === undefined || req.body?.openingBalance === '' ? 0 : Number(req.body.openingBalance);
  if (!name || name.length > 100) return apiError(res, 400, 'INVALID_NAME', 'Enter a customer name between 1 and 100 characters.');
  if (!Number.isFinite(openingBalance) || openingBalance < 0 || openingBalance > 100_000_000) return apiError(res, 400, 'INVALID_OPENING_BALANCE', 'Opening balance must be zero or a positive valid amount.');
  try {
    const result = await updateData((store) => {
      const exists = store.customers.find((item) => item.name.toLocaleLowerCase('en-IN') === name.toLocaleLowerCase('en-IN'));
      if (exists) return { duplicate: true, customer: publicCustomer(exists, store.transactions) };
      const customer = { id: randomUUID(), name, phone, openingBalance: fromCents(Math.round(openingBalance * 100)), createdAt: new Date().toISOString() };
      store.customers.push(customer);
      store.auditLog.push({ id: randomUUID(), action: 'customer_created', customerId: customer.id, at: customer.createdAt });
      return { duplicate: false, customer: publicCustomer(customer, store.transactions) };
    });
    res.status(result.duplicate ? 200 : 201).json({ ...result.customer, duplicate: result.duplicate });
  } catch (error) {
    apiError(res, 500, 'CUSTOMER_SAVE_FAILED', error.message);
  }
});

app.post('/api/customers/:id/merge', async (req, res) => {
  const targetCustomerId = typeof req.body?.targetCustomerId === 'string' ? req.body.targetCustomerId : '';
  if (!targetCustomerId) return apiError(res, 400, 'TARGET_REQUIRED', 'Choose the customer account to keep.');
  if (targetCustomerId === req.params.id) return apiError(res, 400, 'SAME_CUSTOMER', 'Choose a different customer account.');
  try {
    const result = await updateData((store) => {
      const merged = mergeCustomerAccounts(store, req.params.id, targetCustomerId);
      if (merged.error) return merged;
      return { ...merged, customer: publicCustomer(merged.customer, store.transactions) };
    });
    if (result.error === 'SOURCE_NOT_FOUND') return apiError(res, 404, 'SOURCE_NOT_FOUND', 'The customer account to merge was not found.');
    if (result.error === 'TARGET_NOT_FOUND') return apiError(res, 404, 'TARGET_NOT_FOUND', 'The customer account to keep was not found.');
    res.json(result);
  } catch (error) {
    apiError(res, 500, 'CUSTOMER_MERGE_FAILED', error.message);
  }
});

app.get('/api/customers/:id/ledger', async (req, res) => {
  try {
    const store = await readData();
    const customer = store.customers.find((item) => item.id === req.params.id);
    if (!customer) return apiError(res, 404, 'NOT_FOUND', 'Customer not found.');
    res.json(customerLedger(customer, store.transactions));
  } catch (error) {
    apiError(res, 500, 'LEDGER_READ_FAILED', error.message);
  }
});

app.get('/api/reports/summary', async (_req, res) => {
  try {
    const store = await readData();
    const balances = store.customers.map((customer) => publicCustomer(customer, store.transactions));
    const outstanding = balances.reduce((sum, customer) => sum + Math.max(0, Math.round(customer.balance * 100)), 0);
    res.json({ ...summarizeTransactions(store.transactions), outstanding: fromCents(outstanding), customersWithBalance: balances.filter((customer) => customer.balance > 0).length });
  } catch (error) {
    apiError(res, 500, 'REPORT_FAILED', error.message);
  }
});

app.post('/api/demo/reset', async (_req, res) => {
  try {
    const store = await resetDemoData();
    res.json({ ok: true, message: 'Local demo data has been reset.', customers: store.customers.length, transactions: store.transactions.length });
  } catch (error) {
    apiError(res, 500, 'RESET_FAILED', error.message);
  }
});

app.use((error, _req, res, _next) => {
  console.error('Unhandled API error:', error);
  apiError(res, 500, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
});

const port = Number(process.env.PORT || 4100);
app.listen(port, () => console.log(`VyaparVoice API running on port ${port} (local JSON persistence)`));
