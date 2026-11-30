function normalize(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('en-IN')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function uniqueById(customers) {
  return [...new Map(customers.map((customer) => [customer.id, customer])).values()];
}

/**
 * Resolve a spoken customer label conservatively.
 * Exact canonical name/alias wins. A single spoken first-name token can match a
 * unique customer's first-name token. Ambiguous and unknown names are never guessed.
 */
export function resolveCustomerName(spokenName, customers = []) {
  const query = normalize(spokenName);
  if (!query) return { status: 'unmatched', customer: null, candidates: [] };

  const exact = uniqueById(customers.filter((customer) => {
    const labels = [customer.name, ...(Array.isArray(customer.aliases) ? customer.aliases : [])];
    return labels.some((label) => normalize(label) === query);
  }));
  if (exact.length === 1) return { status: 'matched', customer: exact[0], candidates: exact };
  if (exact.length > 1) return { status: 'ambiguous', customer: null, candidates: exact };

  const queryTokens = query.split(' ');
  let partial = [];
  if (queryTokens.length === 1 && queryTokens[0].length >= 3) {
    partial = customers.filter((customer) => normalize(customer.name).split(' ')[0] === queryTokens[0]);
  } else if (queryTokens.length > 1) {
    partial = customers.filter((customer) => {
      const fullName = normalize(customer.name);
      return fullName.startsWith(`${query} `) || query.startsWith(`${fullName} `);
    });
  }
  partial = uniqueById(partial);
  if (partial.length === 1) return { status: 'matched', customer: partial[0], candidates: partial };
  if (partial.length > 1) return { status: 'ambiguous', customer: null, candidates: partial };
  return { status: 'unmatched', customer: null, candidates: [] };
}

export function attachVoiceCustomerMatch(interpretation, customers = []) {
  if (!interpretation?.draft || !['credit', 'payment'].includes(interpretation.draft.kind)) {
    return interpretation;
  }
  const match = resolveCustomerName(interpretation.draft.name, customers);
  if (match.status === 'matched') {
    return {
      ...interpretation,
      draft: { ...interpretation.draft, name: match.customer.name },
      customerMatch: { status: 'matched', customerId: match.customer.id, canonicalName: match.customer.name },
    };
  }
  const candidates = match.candidates.map((customer) => customer.name);
  return {
    ...interpretation,
    draft: null,
    missingFields: [...new Set([...(interpretation.missingFields || []), 'account_name'])],
    customerMatch: { status: match.status, candidates },
    clarificationQuestion: match.status === 'ambiguous'
      ? `I found multiple customers matching “${interpretation.draft.name}”: ${candidates.join(', ')}. Please select the correct customer in Customers before recording this transaction.`
      : `I could not match “${interpretation.draft.name}” to an existing customer. Please add the customer in Customers first, then record the transaction again.`,
  };
}

/** Merge a duplicate customer account into a canonical record without deleting ledger history. */
export function mergeCustomerAccounts(store, sourceCustomerId, targetCustomerId, at = new Date().toISOString()) {
  if (!sourceCustomerId || !targetCustomerId || sourceCustomerId === targetCustomerId) {
    return { error: 'INVALID_MERGE' };
  }
  const source = store.customers.find((item) => item.id === sourceCustomerId);
  const target = store.customers.find((item) => item.id === targetCustomerId);
  if (!source) return { error: 'SOURCE_NOT_FOUND' };
  if (!target) return { error: 'TARGET_NOT_FOUND' };

  const sourceName = source.name;
  const targetName = target.name;
  target.openingBalance = Number((Number(target.openingBalance || 0) + Number(source.openingBalance || 0)).toFixed(2));
  const aliases = new Set([...(Array.isArray(target.aliases) ? target.aliases : []), sourceName, ...(Array.isArray(source.aliases) ? source.aliases : [])].filter((item) => item && item !== targetName));
  target.aliases = [...aliases];

  let movedTransactions = 0;
  for (const transaction of store.transactions) {
    if (transaction.customerId === source.id) {
      transaction.customerId = target.id;
      transaction.name = target.name;
      transaction.updatedAt = at;
      movedTransactions += 1;
    }
  }

  store.customers = store.customers.filter((item) => item.id !== source.id);
  store.auditLog ??= [];
  store.auditLog.push({
    id: `audit-merge-${source.id}-${target.id}-${Date.parse(at) || Date.now()}`,
    action: 'customer_merged',
    customerId: target.id,
    at,
    details: {
      sourceCustomerId: source.id,
      sourceName,
      targetName,
      movedTransactions,
      sourceOpeningBalance: source.openingBalance || 0,
    },
  });
  return { customer: target, mergedCustomerName: sourceName, movedTransactions };
}
