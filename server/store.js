import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const dataDirectory = process.env.VV_DATA_DIR || path.join(process.cwd(), 'data');
const dataFile = path.join(dataDirectory, 'vyaparvoice.local.json');
let writeChain = Promise.resolve();

function minutesAgo(minutes) {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function createDemoStore() {
  const customers = [
    { id: 'cust-ramesh', name: 'Ramesh Kumar', phone: '•••• 4821', openingBalance: 1950, createdAt: minutesAgo(60 * 24 * 20) },
    { id: 'cust-mohan', name: 'Mohan', phone: '•••• 7610', openingBalance: 1000, createdAt: minutesAgo(60 * 24 * 18) },
    { id: 'cust-lakshmi', name: 'Lakshmi', phone: '•••• 1248', openingBalance: 1320, createdAt: minutesAgo(60 * 24 * 15) },
    { id: 'cust-suresh', name: 'Suresh', phone: '•••• 0982', openingBalance: 560, createdAt: minutesAgo(60 * 24 * 12) },
    { id: 'cust-anitha', name: 'Anitha', phone: '•••• 3384', openingBalance: 0, createdAt: minutesAgo(60 * 24 * 10) },
  ];
  const transaction = (id, name, amount, kind, description, minutes, customerId = null, status = 'posted', source = 'voice') => ({
    id, customerId, name, amount, kind, description, status, source,
    createdAt: minutesAgo(minutes), updatedAt: minutesAgo(minutes),
    idempotencyKey: `seed-${id}`,
  });
  return {
    version: 2,
    shop: { id: 'demo-shop', name: 'Shree Lakshmi Stores', currency: 'INR', timezone: 'Asia/Kolkata' },
    customers,
    transactions: [
      transaction('tx-ramesh-credit', 'Ramesh Kumar', 500, 'credit', 'Groceries · Udhaar', 12, 'cust-ramesh'),
      transaction('tx-mohan-payment', 'Mohan', 200, 'payment', 'Payment received', 36, 'cust-mohan'),
      transaction('tx-walkin-sale', 'Walk-in customer', 850, 'sale', 'Cash sale', 59, null, 'posted', 'manual'),
      transaction('tx-sharma-supplier', 'Sharma Traders', 1500, 'supplier_payment', 'Supplier payment', 82, null, 'posted', 'voice'),
      transaction('tx-lakshmi-pending', 'Lakshmi', 320, 'credit', 'Rice & essentials', 104, 'cust-lakshmi', 'pending', 'voice'),
    ],
    auditLog: [],
    idempotencyKeys: ['seed-tx-ramesh-credit', 'seed-tx-mohan-payment', 'seed-tx-walkin-sale', 'seed-tx-sharma-supplier', 'seed-tx-lakshmi-pending'],
  };
}

async function readStore() {
  await mkdir(dataDirectory, { recursive: true });
  try {
    const contents = await readFile(dataFile, 'utf8');
    const parsed = JSON.parse(contents);
    if (!parsed || !Array.isArray(parsed.customers) || !Array.isArray(parsed.transactions)) {
      throw new Error('The local VyaparVoice data file has an invalid structure.');
    }
    return parsed;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const initial = createDemoStore();
    await writeStore(initial);
    return initial;
  }
}

async function writeStore(store) {
  await mkdir(dataDirectory, { recursive: true });
  const temporaryFile = `${dataFile}.${process.pid}.${randomUUID()}.tmp`;
  await writeFile(temporaryFile, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
  await rename(temporaryFile, dataFile);
}

export function getDataFilePath() {
  return dataFile;
}

export async function readData() {
  await writeChain;
  const store = await readStore();
  return structuredClone(store);
}

export function updateData(mutator) {
  const operation = writeChain.then(async () => {
    const store = await readStore();
    const result = await mutator(store);
    await writeStore(store);
    return structuredClone(result);
  });
  writeChain = operation.catch(() => undefined);
  return operation;
}

export async function resetDemoData() {
  return updateData(async (store) => {
    const fresh = createDemoStore();
    Object.assign(store, fresh);
    return store;
  });
}
