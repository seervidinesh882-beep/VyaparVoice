import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard, BookOpen, Users, Receipt, ChartNoAxesCombined, Settings,
  Mic, Search, Bell, Plus, ArrowDownLeft, ArrowUpRight, Wallet, IndianRupee,
  Check, Undo2, X, ChevronRight, CalendarDays, Filter, Sparkles, CircleHelp,
  AlertCircle, Wifi, WifiOff, UserPlus, RotateCcw,
} from 'lucide-react';
import { api, type Customer, type Transaction, type TransactionKind, type TransactionStatus } from './lib/api';
import './voice-mode.css';

type Page = 'Overview' | 'Transactions' | 'Customers' | 'Customer ledger' | 'Expenses' | 'Reports' | 'Settings';

const money = (value: number) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const timeLabel = (value: string) => new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const dateLabel = (value: string) => new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const dayLabel = () => new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase();

const demoCustomers: Customer[] = [
  { id: 'cust-ramesh', name: 'Ramesh Kumar', phone: '•••• 4821', openingBalance: 1950, createdAt: new Date().toISOString() },
  { id: 'cust-mohan', name: 'Mohan', phone: '•••• 7610', openingBalance: 1000, createdAt: new Date().toISOString() },
  { id: 'cust-lakshmi', name: 'Lakshmi', phone: '•••• 1248', openingBalance: 1320, createdAt: new Date().toISOString() },
  { id: 'cust-suresh', name: 'Suresh', phone: '•••• 0982', openingBalance: 560, createdAt: new Date().toISOString() },
  { id: 'cust-anitha', name: 'Anitha', phone: '•••• 3384', openingBalance: 0, createdAt: new Date().toISOString() },
];
const seedNow = Date.now();
const demoTransactions: Transaction[] = [
  { id: 'tx-ramesh-credit', customerId: 'cust-ramesh', name: 'Ramesh Kumar', amount: 500, kind: 'credit', description: 'Groceries · Udhaar', status: 'posted', source: 'voice', createdAt: new Date(seedNow - 12 * 60000).toISOString(), updatedAt: new Date(seedNow - 12 * 60000).toISOString() },
  { id: 'tx-mohan-payment', customerId: 'cust-mohan', name: 'Mohan', amount: 200, kind: 'payment', description: 'Payment received', status: 'posted', source: 'voice', createdAt: new Date(seedNow - 36 * 60000).toISOString(), updatedAt: new Date(seedNow - 36 * 60000).toISOString() },
  { id: 'tx-walkin-sale', customerId: null, name: 'Walk-in customer', amount: 850, kind: 'sale', description: 'Cash sale', status: 'posted', source: 'manual', createdAt: new Date(seedNow - 59 * 60000).toISOString(), updatedAt: new Date(seedNow - 59 * 60000).toISOString() },
  { id: 'tx-sharma-supplier', customerId: null, name: 'Sharma Traders', amount: 1500, kind: 'supplier_payment', description: 'Supplier payment', status: 'posted', source: 'voice', createdAt: new Date(seedNow - 82 * 60000).toISOString(), updatedAt: new Date(seedNow - 82 * 60000).toISOString() },
  { id: 'tx-lakshmi-pending', customerId: 'cust-lakshmi', name: 'Lakshmi', amount: 320, kind: 'credit', description: 'Rice & essentials', status: 'pending', source: 'voice', createdAt: new Date(seedNow - 104 * 60000).toISOString(), updatedAt: new Date(seedNow - 104 * 60000).toISOString() },
];

function calculateBalance(customer: Customer, transactions: Transaction[]) {
  const balance = transactions.reduce((current, transaction) => {
    if (transaction.status !== 'posted' || transaction.customerId !== customer.id) return current;
    if (transaction.kind === 'credit') return current + transaction.amount;
    if (transaction.kind === 'payment') return current - transaction.amount;
    return current;
  }, customer.openingBalance || 0);
  return Math.round((balance + Number.EPSILON) * 100) / 100;
}

export default function App() {
  const [page, setPage] = useState<Page>('Overview');
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [backendMode, setBackendMode] = useState<'connecting' | 'connected' | 'local'>('connecting');
  const [listen, setListen] = useState(false);
  const [voiceStarting, setVoiceStarting] = useState(false);
  const [counterSegments, setCounterSegments] = useState(0);
  const [voiceProcessing, setVoiceProcessing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [voiceLanguage, setVoiceLanguage] = useState('');
  const [voiceConfidence, setVoiceConfidence] = useState<number | null>(null);
  const [voiceDraftSaved, setVoiceDraftSaved] = useState(false);
  const [voiceClarification, setVoiceClarification] = useState('');
  const [aiConfigured, setAiConfigured] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recorderStreamRef = useRef<MediaStream | null>(null);
  const recordingTimeoutRef = useRef<number | null>(null);
  const sessionTimeoutRef = useRef<number | null>(null);
  const counterActiveRef = useRef(false);
  const processingCountRef = useRef(0);
  const segmentSequenceRef = useRef(0);
  const latestDisplayedSegmentRef = useRef(0);
  const [query, setQuery] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showCustomer, setShowCustomer] = useState(false);
  const [mergeSourceId, setMergeSourceId] = useState('');
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [amount, setAmount] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [kind, setKind] = useState<TransactionKind>('credit');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);

  function notify(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(''), 3000);
  }

  async function loadBackend() {
    const data = await api.bootstrap();
    setTransactions(data.transactions);
    setCustomers(data.customers);
    setBackendMode('connected');
    api.voiceStatus().then((status) => setAiConfigured(status.configured)).catch(() => setAiConfigured(false));
  }

  useEffect(() => {
    let active = true;
    api.bootstrap().then((data) => {
      if (!active) return;
      setTransactions(data.transactions);
      setCustomers(data.customers);
      setBackendMode('connected');
      api.voiceStatus().then((status) => { if (active) setAiConfigured(status.configured); }).catch(() => { if (active) setAiConfigured(false); });
    }).catch(() => {
      if (!active) return;
      try {
        const savedTransactions = JSON.parse(localStorage.getItem('vv_tx_v2') || 'null');
        const savedCustomers = JSON.parse(localStorage.getItem('vv_customers_v2') || 'null');
        setTransactions(Array.isArray(savedTransactions) ? savedTransactions : demoTransactions);
        setCustomers(Array.isArray(savedCustomers) ? savedCustomers : demoCustomers);
      } catch {
        setTransactions(demoTransactions);
        setCustomers(demoCustomers);
      }
      setBackendMode('local');
    });
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    counterActiveRef.current = false;
    if (recordingTimeoutRef.current !== null) window.clearTimeout(recordingTimeoutRef.current);
    if (sessionTimeoutRef.current !== null) window.clearTimeout(sessionTimeoutRef.current);
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    recorderStreamRef.current?.getTracks().forEach((track) => track.stop());
    recorderStreamRef.current = null;
  }, []);

  useEffect(() => {
    const stopWhenHidden = () => {
      if (document.visibilityState === 'hidden' && counterActiveRef.current) {
        stopCounter('Counter stopped because this page is no longer visible. Start it again when you are ready.');
      }
    };
    const stopOnPageHide = () => {
      if (counterActiveRef.current) stopCounter('Counter stopped because the page is closing.');
    };
    document.addEventListener('visibilitychange', stopWhenHidden);
    window.addEventListener('pagehide', stopOnPageHide);
    return () => {
      document.removeEventListener('visibilitychange', stopWhenHidden);
      window.removeEventListener('pagehide', stopOnPageHide);
    };
  }, []);

  useEffect(() => {
    if (backendMode === 'local') {
      localStorage.setItem('vv_tx_v2', JSON.stringify(transactions));
      localStorage.setItem('vv_customers_v2', JSON.stringify(customers));
    }
  }, [transactions, customers, backendMode]);

  const posted = useMemo(() => transactions.filter((transaction) => transaction.status === 'posted'), [transactions]);
  const sales = posted.filter((transaction) => transaction.kind === 'sale').reduce((sum, transaction) => sum + transaction.amount, 0);
  const credits = posted.filter((transaction) => transaction.kind === 'credit').reduce((sum, transaction) => sum + transaction.amount, 0);
  const collections = posted.filter((transaction) => transaction.kind === 'payment').reduce((sum, transaction) => sum + transaction.amount, 0);
  const expenses = posted.filter((transaction) => transaction.kind === 'expense' || transaction.kind === 'supplier_payment').reduce((sum, transaction) => sum + transaction.amount, 0);
  const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const isToday = (transaction: Transaction) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(transaction.createdAt)) === todayKey;
  const todayPosted = posted.filter(isToday);
  const todaySales = todayPosted.filter((t) => t.kind === 'sale').reduce((sum, t) => sum + t.amount, 0);
  const todayCredits = todayPosted.filter((t) => t.kind === 'credit').reduce((sum, t) => sum + t.amount, 0);
  const todayCollections = todayPosted.filter((t) => t.kind === 'payment').reduce((sum, t) => sum + t.amount, 0);
  const todayExpenses = todayPosted.filter((t) => t.kind === 'expense' || t.kind === 'supplier_payment').reduce((sum, t) => sum + t.amount, 0);
  const customerBalances = customers.map((customer) => ({ ...customer, balance: calculateBalance(customer, transactions) }));
  const outstanding = customerBalances.reduce((sum, customer) => sum + Math.max(0, customer.balance || 0), 0);
  const pendingCount = transactions.filter((transaction) => transaction.status === 'pending').length;
  const selectedCustomer = customerBalances.find((customer) => customer.id === selectedCustomerId) || null;
  const mergeSourceCustomer = customers.find((customer) => customer.id === mergeSourceId) || null;
  const customerEntries = selectedCustomer ? transactions.filter((transaction) => transaction.customerId === selectedCustomer.id).slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) : [];
  const runningBalanceByTransaction = useMemo(() => {
    if (!selectedCustomer) return new Map<string, number>();
    let balance = selectedCustomer.openingBalance || 0;
    const ordered = transactions.filter((transaction) => transaction.customerId === selectedCustomer.id).slice().sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    const balances = new Map<string, number>();
    for (const transaction of ordered) {
      if (transaction.status === 'posted' && transaction.kind === 'credit') balance += transaction.amount;
      if (transaction.status === 'posted' && transaction.kind === 'payment') balance -= transaction.amount;
      balances.set(transaction.id, Math.round((balance + Number.EPSILON) * 100) / 100);
    }
    return balances;
  }, [selectedCustomer, transactions]);

  async function createTransaction(payload: { name: string; amount: number; kind: TransactionKind; note: string; status: TransactionStatus; source: 'manual' | 'voice' }) {
    const idempotencyKey = crypto.randomUUID();
    if (backendMode === 'connected') {
      const created = await api.createTransaction({ ...payload, idempotencyKey });
      setTransactions((current) => [created, ...current.filter((item) => item.id !== created.id)]);
      if (payload.kind === 'credit' || payload.kind === 'payment') {
        const fresh = await api.bootstrap();
        setCustomers(fresh.customers);
        setTransactions(fresh.transactions);
      }
    } else {
      const matched = customers.find((customer) => customer.name.toLocaleLowerCase('en-IN') === payload.name.toLocaleLowerCase('en-IN'));
      let customerId = matched?.id || null;
      if ((payload.kind === 'credit' || payload.kind === 'payment') && !customerId) {
        const createdCustomer: Customer = { id: crypto.randomUUID(), name: payload.name, phone: '', openingBalance: 0, createdAt: new Date().toISOString() };
        setCustomers((current) => [...current, createdCustomer]);
        customerId = createdCustomer.id;
      }
      const now = new Date().toISOString();
      const created: Transaction = { id: crypto.randomUUID(), customerId, name: payload.name, amount: payload.amount, kind: payload.kind, description: payload.note, status: payload.status, source: payload.source, createdAt: now, updatedAt: now, idempotencyKey };
      setTransactions((current) => [created, ...current]);
    }
    notify(payload.status === 'pending' ? 'Voice draft saved — please review it' : 'Transaction saved to your ledger');
  }

  async function confirmTransaction(id: string) {
    try {
      if (backendMode === 'connected') {
        const updated = await api.confirmTransaction(id);
        setTransactions((current) => current.map((item) => item.id === id ? updated : item));
        if (updated.kind === 'credit' || updated.kind === 'payment') await loadBackend();
      } else {
        setTransactions((current) => current.map((item) => item.id === id ? { ...item, status: 'posted', updatedAt: new Date().toISOString() } : item));
      }
      notify('Transaction confirmed and included in balances');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not confirm transaction'); }
  }

  async function voidTransaction(id: string) {
    if (!window.confirm('Void this transaction? It will remain in the audit history but will no longer affect balances.')) return;
    try {
      if (backendMode === 'connected') {
        const updated = await api.voidTransaction(id);
        setTransactions((current) => current.map((item) => item.id === id ? updated : item));
      } else {
        setTransactions((current) => current.map((item) => item.id === id ? { ...item, status: 'void', voidReason: 'Voided by shop owner', updatedAt: new Date().toISOString() } : item));
      }
      notify('Transaction voided; ledger balances recalculated');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not void transaction'); }
  }

  function beginCustomerMerge(sourceCustomerId: string) {
    if (backendMode !== 'connected') { notify('Customer merging requires the local backend.'); return; }
    const firstTarget = customers.find((customer) => customer.id !== sourceCustomerId);
    if (!firstTarget) { notify('Add another customer before merging accounts.'); return; }
    setMergeSourceId(sourceCustomerId);
    setMergeTargetId(firstTarget.id);
  }

  async function submitCustomerMerge() {
    if (!mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId) { notify('Choose a different customer account to keep.'); return; }
    const source = customers.find((customer) => customer.id === mergeSourceId);
    const target = customers.find((customer) => customer.id === mergeTargetId);
    if (!source || !target) { notify('Could not find both customer accounts. Refresh and try again.'); return; }
    const accepted = window.confirm(`Merge “${source.name}” into “${target.name}”? All transactions and the opening balance will move to ${target.name}. The source customer record will be removed, and the merge will be recorded in the audit log.`);
    if (!accepted) return;
    setBusy(true);
    try {
      await api.mergeCustomer(source.id, target.id);
      await loadBackend();
      if (selectedCustomerId === source.id) setSelectedCustomerId(target.id);
      setMergeSourceId(''); setMergeTargetId('');
      notify(`Merged ${source.name} into ${target.name}. ${source.name} is saved as an alias.`);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not merge customer accounts');
    } finally { setBusy(false); }
  }

  async function addCustomer() {
    const cleanName = customerName.trim();
    const balanceValue = Number(openingBalance || 0);
    if (!cleanName || !Number.isFinite(balanceValue) || balanceValue < 0) { notify('Enter a valid customer name and opening balance'); return; }
    setBusy(true);
    try {
      if (backendMode === 'connected') {
        await api.createCustomer({ name: cleanName, phone: customerPhone.trim(), openingBalance: balanceValue });
        const fresh = await api.bootstrap();
        setCustomers(fresh.customers);
        setTransactions(fresh.transactions);
      } else {
        if (customers.some((customer) => customer.name.toLocaleLowerCase('en-IN') === cleanName.toLocaleLowerCase('en-IN'))) { notify('A customer with this name already exists'); setBusy(false); return; }
        setCustomers((current) => [...current, { id: crypto.randomUUID(), name: cleanName, phone: customerPhone.trim(), openingBalance: balanceValue, createdAt: new Date().toISOString() }]);
      }
      setShowCustomer(false); setCustomerName(''); setCustomerPhone(''); setOpeningBalance('0');
      notify('Customer added successfully');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not add customer'); }
    finally { setBusy(false); }
  }

  async function resetDemo() {
    if (!window.confirm('Reset all local demo entries and customers to the original sample data?')) return;
    try {
      if (backendMode === 'connected') {
        await api.resetDemo();
        await loadBackend();
      } else {
        setTransactions(demoTransactions); setCustomers(demoCustomers);
      }
      notify('Demo data restored');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not reset demo data'); }
  }

  async function processVoiceAudio(audio: Blob, segmentId: number) {
    // Ignore tiny chunks that usually contain only recorder startup/silence noise.
    if (!audio.size || audio.size < 1200) return;
    processingCountRef.current += 1;
    setVoiceProcessing(true);
    try {
      const result = await api.voiceUnderstand(audio);
      const cleanTranscript = (result.transcript || '').trim();
      if (!cleanTranscript) return;

      if (segmentId >= latestDisplayedSegmentRef.current) {
        latestDisplayedSegmentRef.current = segmentId;
        setTranscript(cleanTranscript);
        setVoiceLanguage(result.languageCode || 'unknown');
        setVoiceConfidence(result.confidence);
      }

      if (!result.isBusinessTransaction) {
        if (segmentId >= latestDisplayedSegmentRef.current) {
          latestDisplayedSegmentRef.current = segmentId;
          setVoiceClarification('No business transaction was detected in the latest clip. It was not added to the ledger.');
        }
        return;
      }
      if (!result.draft) {
        const clarification = result.clarificationQuestion || `Please clarify: ${result.missingFields.join(', ') || 'transaction details'}.`;
        if (segmentId >= latestDisplayedSegmentRef.current) {
          latestDisplayedSegmentRef.current = segmentId;
          setVoiceClarification(clarification);
        }
        if (!counterActiveRef.current) notify(clarification);
        return;
      }

      if (segmentId >= latestDisplayedSegmentRef.current) {
        latestDisplayedSegmentRef.current = segmentId;
        setVoiceClarification('');
      }
      // The existing createTransaction path stores voice entries as pending drafts.
      // Nothing is posted to the ledger until the shopkeeper confirms it.
      await createTransaction({ ...result.draft, status: 'pending', source: 'voice' });
      setVoiceDraftSaved(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Voice AI could not process this clip.';
      if (segmentId >= latestDisplayedSegmentRef.current) {
        latestDisplayedSegmentRef.current = segmentId;
        setVoiceClarification(message);
      }
      if (!counterActiveRef.current || !/no clear speech/i.test(message)) notify(message);
    } finally {
      processingCountRef.current = Math.max(0, processingCountRef.current - 1);
      setVoiceProcessing(processingCountRef.current > 0);
    }
  }

  function releaseVoiceStream() {
    recorderStreamRef.current?.getTracks().forEach((track) => track.stop());
    recorderStreamRef.current = null;
    recorderRef.current = null;
  }

  function stopCounter(message = 'Counter stopped. The microphone has been released.') {
    const wasActive = counterActiveRef.current;
    counterActiveRef.current = false;
    setListen(false);

    if (recordingTimeoutRef.current !== null) {
      window.clearTimeout(recordingTimeoutRef.current);
      recordingTimeoutRef.current = null;
    }
    if (sessionTimeoutRef.current !== null) {
      window.clearTimeout(sessionTimeoutRef.current);
      sessionTimeoutRef.current = null;
    }

    const recorder = recorderRef.current;
    if (recorder?.state === 'recording') {
      try {
        recorder.stop();
      } catch {
        releaseVoiceStream();
      }
    } else {
      releaseVoiceStream();
    }
    if (wasActive) notify(message);
  }

  function startCounterSegment(stream: MediaStream) {
    if (!counterActiveRef.current) return;

    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
    const preferredType = candidates.find((type) => MediaRecorder.isTypeSupported(type));
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, preferredType ? { mimeType: preferredType } : undefined);
    } catch (error) {
      stopCounter(error instanceof Error ? error.message : 'Could not start the next audio segment.');
      return;
    }

    const chunks: Blob[] = [];
    recorderRef.current = recorder;
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };
    recorder.onerror = () => {
      stopCounter('Audio capture failed. Check microphone permission and restart Counter Mode.');
    };
    recorder.onstop = () => {
      if (recordingTimeoutRef.current !== null) {
        window.clearTimeout(recordingTimeoutRef.current);
        recordingTimeoutRef.current = null;
      }
      if (recorderRef.current === recorder) recorderRef.current = null;

      const audio = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      if (audio.size >= 1200) {
        setCounterSegments((count) => count + 1);
        const segmentId = ++segmentSequenceRef.current;
        // Start the next clip before waiting for Sarvam's network response.
        // A maximum of two in-flight clips prevents an unbounded API queue.
        void processVoiceAudio(audio, segmentId);
      }

      if (counterActiveRef.current) {
        if (processingCountRef.current >= 2) {
          stopCounter('Counter paused because AI processing is falling behind. Review the drafts, then start a new session.');
        } else {
          startCounterSegment(stream);
        }
      } else if (recorderStreamRef.current === stream) {
        releaseVoiceStream();
      }
    };

    try {
      recorder.start();
      recordingTimeoutRef.current = window.setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, 15_000);
    } catch (error) {
      stopCounter(error instanceof Error ? error.message : 'Could not start audio capture.');
    }
  }

  async function startVoice() {
    if (counterActiveRef.current) {
      stopCounter();
      return;
    }
    if (voiceStarting || voiceProcessing) return;
    if (backendMode !== 'connected') { notify('Start the VyaparVoice API before using live voice AI.'); return; }
    if (!aiConfigured) { notify('Voice AI setup needed: add SARVAM_API_KEY to the backend .env file.'); return; }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      notify('This browser cannot record audio. Use the latest Chrome browser on localhost.');
      return;
    }

    const consent = window.confirm(
      'Start Business Listening Mode? The microphone will stay active while this page is visible. VyaparVoice records separate 15-second clips and sends each usable clip to Sarvam AI for transcription and transaction detection. Make sure people in the listening area have been informed and have agreed. You can stop at any time.'
    );
    if (!consent) return;

    setVoiceStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      recorderStreamRef.current = stream;
      counterActiveRef.current = true;
      setListen(true);
      setCounterSegments(0);
      setTranscript('');
      setVoiceLanguage('');
      setVoiceConfidence(null);
      setVoiceDraftSaved(false);
      setVoiceClarification('');
      segmentSequenceRef.current = 0;
      latestDisplayedSegmentRef.current = 0;
      sessionTimeoutRef.current = window.setTimeout(() => {
        stopCounter('The 5-minute demo session limit was reached. Start a new session when ready.');
      }, 5 * 60 * 1000);
      startCounterSegment(stream);
      if (counterActiveRef.current) {
        notify('Counter started. Keep this tab visible; detected transactions will be saved as drafts for review.');
      }
    } catch (error) {
      counterActiveRef.current = false;
      setListen(false);
      releaseVoiceStream();
      notify(error instanceof Error ? error.message : 'Microphone permission was not granted.');
    } finally {
      setVoiceStarting(false);
    }
  }

  const filtered = transactions.filter((transaction) => `${transaction.name} ${transaction.description} ${transaction.kind} ${transaction.status}`.toLowerCase().includes(query.toLowerCase()));
  const nav = [
    ['Overview', LayoutDashboard], ['Transactions', BookOpen], ['Customers', Users],
    ['Expenses', Receipt], ['Reports', ChartNoAxesCombined], ['Settings', Settings],
  ] as const;

  return <div className="app">
    <aside className="sidebar">
      <div className="brand"><div className="brandmark">v.</div><div><b>VyaparVoice</b><small>SMART BOOKKEEPING</small></div></div>
      <div className="shop"><div className="shopicon">🏪</div><div><b>Shree Lakshmi Stores</b><small>Local owner workspace</small></div><ChevronRight size={15}/></div>
      <div className="navlabel">WORKSPACE</div>
      {nav.map(([label, Icon]) => <button className={`navitem ${page === label ? 'active' : ''}`} key={label} onClick={() => setPage(label)}><Icon size={18}/>{label}{label === 'Transactions' && pendingCount > 0 && <span className="pillcount">{pendingCount}</span>}</button>)}
      <div className="sidebottom"><div className="help"><CircleHelp size={18}/><div><b>Need help?</b><small>We're here for you</small></div></div><div className="profile"><div className="avatar">S</div><div><b>Shop Owner</b><small>Development workspace</small></div><Settings size={16}/></div></div>
    </aside>

    <main className="main">
      <header className="topbar"><div className="crumb"><span>Workspace</span><ChevronRight size={14}/><b>{page}</b></div><div className="topactions"><span className={`live ${backendMode === 'connected' ? 'connected' : backendMode === 'local' ? 'local' : ''}`}>{backendMode === 'connected' ? <><i/>Local backend</> : backendMode === 'local' ? <><i/>Browser demo</> : 'Connecting…'}</span><button className="iconbtn" title="Notifications"><Bell size={18}/></button><button className="avatar small">S</button></div></header>
      <div className="content">
        <div className="welcome"><div><p className="eyebrow">{dayLabel()}</p><h1>{page === 'Overview' ? 'Good evening, Shop Owner 👋' : page}</h1><p className="muted">{page === 'Customer ledger' ? 'A clear record of every credit and payment.' : "Here's how your business is doing today."}</p></div><button className="primary" onClick={() => { setKind('credit'); setShowAdd(true); }}><Plus size={17}/> Add transaction</button></div>

        {page === 'Overview' && <>
          <div className="hero"><div className="hero-left"><div className="hero-tag"><Sparkles size={14}/> YOUR DAILY BUSINESS SNAPSHOT</div><p className="hero-label">Today's cash sales</p><h2>{money(todaySales)}</h2><p className="hero-sub">A little progress, every day.</p><div className="hero-bottom"><div><small>Collected today</small><b>{money(todayCollections)}</b></div><div><small>Credit given</small><b>{money(todayCredits)}</b></div><div><small>Expenses</small><b>{money(todayExpenses)}</b></div></div></div><div className="hero-art"><div className="circle c1"/><div className="circle c2"/><div className="shopillustration">🛍️</div><div className="artnote"><span>✓</span> Ledger balances verified</div></div></div>
          <div className="stats"><div className="stat"><div className="stat-icon green"><Wallet size={18}/></div><small>Outstanding udhaar</small><b>{money(outstanding)}</b><span className="statfoot">Across {customerBalances.filter((customer) => customer.balance > 0).length} customers</span></div><div className="stat"><div className="stat-icon blue"><ArrowDownLeft size={18}/></div><small>Payments received today</small><b>{money(todayCollections)}</b><span className="statfoot">Confirmed entries only</span></div><div className="stat"><div className="stat-icon orange"><ArrowUpRight size={18}/></div><small>Credit given today</small><b>{money(todayCredits)}</b><span className="statfoot">Confirmed entries only</span></div><div className="stat"><div className="stat-icon purple"><Receipt size={18}/></div><small>Business outflow today</small><b>{money(todayExpenses)}</b><span className="statfoot">Expenses + supplier payments</span></div></div>
          <div className="gridmain"><section className="panel transactions"><div className="panelhead"><div><h3>Recent transactions</h3><p>Latest activity in your shop</p></div><button className="textbtn" onClick={() => setPage('Transactions')}>View all <ChevronRight size={15}/></button></div><TxList list={transactions.slice(0, 6)} onConfirm={confirmTransaction} onVoid={voidTransaction}/></section><section className="panel voicepanel counter-panel"><div className="voice-head"><div className="voicebadge"><Mic size={19}/></div><div><h3>Business Listening Mode</h3><p>Start once. Review detected entries before posting.</p></div><span className={`status ${listen ? 'on' : ''}`}>{listen ? 'Counter active' : voiceProcessing ? 'Understanding' : aiConfigured ? 'AI ready' : 'AI setup needed'}</span></div><div className={`voiceorb ${listen ? 'listening' : ''}`}><div className="orbinner"><Mic size={28}/></div></div><p className="voicehint">{listen ? 'Microphone active · analyzing short clips' : voiceStarting ? 'Requesting microphone access…' : voiceProcessing ? 'Finishing the previous audio clip…' : 'Start a visible listening session at your shop counter'}</p><button className={`voicebtn counter-action ${listen ? 'recording' : ''}`} onClick={startVoice} disabled={!aiConfigured || voiceStarting || (!listen && voiceProcessing)}>{listen ? 'Stop Counter' : voiceStarting ? 'Starting Counter…' : voiceProcessing ? 'Processing previous clips…' : aiConfigured ? <><Mic size={17}/> Start Counter</> : 'Configure voice AI'}</button>{listen && <div className="counter-meta"><b><span className="counter-live-dot"/> LIVE SESSION</b><span>{counterSegments} clips captured · 15 seconds each</span><small>Keep this tab visible. The session stops if you switch away or after 5 minutes.</small></div>}{transcript && <><div className="transcript">“{transcript}”</div><div className="voice-meta">Language: {voiceLanguage || 'Unknown'}{voiceConfidence !== null ? ` · AI confidence ${Math.round(voiceConfidence * 100)}%` : ''} · {voiceDraftSaved ? 'At least one clip saved as a review draft' : 'No draft saved yet'}</div>{voiceClarification && <div className="voice-clarification">{voiceClarification}</div>}</>}<div className="examples"><small>BUSINESS LISTENING FLOW</small><span>Start Counter once before serving customers.</span><span>Short audio clips are analyzed for credit, payments, sales and expenses.</span><span>Detected entries stay pending until you confirm them.</span><p className="voice-disclaimer">{aiConfigured ? 'Every usable 15-second clip is sent to Sarvam AI for transcription and classification; non-business clips are not added to the ledger. Only run where people nearby are informed and have agreed. The page must remain visible; this is not locked-screen or native Android background listening.' : 'Add SARVAM_API_KEY to the backend .env file to enable multilingual AI voice.'}</p></div></section></div>
          <section className="panel customerspanel"><div className="panelhead"><div><h3>Customers with balances</h3><p>Calculated from opening balances and posted ledger entries</p></div><button className="textbtn" onClick={() => setPage('Customers')}>All customers <ChevronRight size={15}/></button></div><div className="customerrow">{customerBalances.filter((customer) => customer.balance > 0).slice(0, 4).map((customer, index) => <div className="customer" key={customer.id}><div className={`avatar a${index % 4}`}>{customer.name[0]}</div><div><b>{customer.name}</b><small>{customer.phone || 'No phone added'}</small></div><strong>{money(customer.balance)}</strong></div>)}</div></section>
        </>}

        {page === 'Transactions' && <section className="panel"><div className="panelhead"><div><h3>Transaction history</h3><p>Posted, pending and voided entries remain visible for audit</p></div><button className="primary" onClick={() => setShowAdd(true)}><Plus size={16}/> Add entry</button></div><div className="searchbar"><Search size={16}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, note, type or status..."/><button><Filter size={16}/> Search</button></div><TxList list={filtered} onConfirm={confirmTransaction} onVoid={voidTransaction}/></section>}

        {page === 'Customers' && <section className="panel"><div className="panelhead"><div><h3>Your customers</h3><p>Live balances from each customer's ledger</p></div><button className="primary" onClick={() => setShowCustomer(true)}><UserPlus size={16}/> Add customer</button></div>{customerBalances.map((customer, index) => <div className="customer full" key={customer.id}><div className={`avatar a${index % 4}`}>{customer.name[0]}</div><div className="customer-main"><b>{customer.name}</b><small>{customer.phone || 'No phone added'} · Opening {money(customer.openingBalance)}</small></div><strong className={customer.balance < 0 ? 'advance' : ''}>{customer.balance < 0 ? `Advance ${money(Math.abs(customer.balance))}` : money(customer.balance)}</strong><button className="textbtn" onClick={() => { setSelectedCustomerId(customer.id); setPage('Customer ledger'); }}>Ledger <ChevronRight size={15}/></button><button className="secondary merge-action" onClick={() => beginCustomerMerge(customer.id)}>Merge</button></div>)}{customerBalances.length === 0 && <div className="empty">No customers yet. Add your first customer.</div>}</section>}

        {page === 'Customer ledger' && <section className="panel"><div className="panelhead"><div><h3>{selectedCustomer?.name || 'Customer ledger'}</h3><p>{selectedCustomer?.phone || 'Customer account'} · Opening balance {money(selectedCustomer?.openingBalance || 0)}</p></div><div className="ledger-head-actions"><button className="secondary" onClick={() => setPage('Customers')}>Back to customers</button>{selectedCustomer && <button className="primary" onClick={() => { setName(selectedCustomer.name); setKind('credit'); setShowAdd(true); }}><Plus size={15}/> Add entry</button>}</div></div>{selectedCustomer ? <><div className="ledger-balance"><span>Current outstanding balance</span><b>{selectedCustomer.balance < 0 ? `Advance ${money(Math.abs(selectedCustomer.balance))}` : money(selectedCustomer.balance)}</b><small>Pending and voided entries do not change this balance.</small></div><div className="ledger-rows">{customerEntries.length === 0 ? <div className="empty">No transactions for this customer yet.</div> : customerEntries.map((transaction) => <div className={`ledger-row ${transaction.status}`} key={transaction.id}><div><b>{transaction.description || transaction.kind}</b><small>{dateLabel(transaction.createdAt)} · {timeLabel(transaction.createdAt)} · {transaction.status.toUpperCase()}</small></div><div><strong>{transaction.kind === 'credit' ? '+' : transaction.kind === 'payment' ? '−' : ''}{money(transaction.amount)}</strong><small>Running balance: {money(runningBalanceByTransaction.get(transaction.id) ?? calculateBalance(selectedCustomer, []))}</small></div></div>)}</div></> : <div className="empty">Choose a customer from the Customers page to view their ledger.</div>}</section>}

        {page === 'Expenses' && <section className="panel"><div className="panelhead"><div><h3>Expenses & supplier payments</h3><p>Business outflows recorded in the ledger</p></div><button className="primary" onClick={() => { setKind('expense'); setName(''); setShowAdd(true); }}><Plus size={16}/> Add expense</button></div><TxList list={transactions.filter((transaction) => transaction.kind === 'expense' || transaction.kind === 'supplier_payment')} onConfirm={confirmTransaction} onVoid={voidTransaction}/></section>}

        {page === 'Reports' && <section className="panel"><div className="panelhead"><div><h3>Business summary</h3><p>Confirmed transactions · current local demo data</p></div><span className="secondary"><CalendarDays size={16}/> Today</span></div><div className="reportgrid"><Report label="Today's cash sales" value={todaySales}/><Report label="Today's collections" value={todayCollections}/><Report label="Today's credit given" value={todayCredits}/><Report label="Today's outflow" value={todayExpenses}/><Report label="All-time outstanding" value={outstanding}/><Report label="All-time sales" value={posted.filter((t) => t.kind === 'sale').reduce((sum, t) => sum + t.amount, 0)}/><Report label="All-time credit" value={credits}/><Report label="All-time collections" value={collections}/></div><p className="muted">Amounts exclude pending and voided transactions. Detailed period filters and exports will follow after the core data layer is verified.</p></section>}

        {page === 'Settings' && <section className="panel"><h3>Settings</h3><p className="muted">Fresh-start development workspace</p><div className="setting"><div><b>Backend connection</b><small>{backendMode === 'connected' ? 'Connected to your local Express API with file-based persistence.' : backendMode === 'local' ? 'API unavailable. This browser is using local demo storage.' : 'Checking API connection…'}</small></div><span className="connection-icon">{backendMode === 'connected' ? <Wifi size={18}/> : <WifiOff size={18}/>}</span></div><div className="setting"><div><b>Listening mode</b><small>Counter Mode records visible 15-second clips after you start it. It stops when you press Stop, switch away from this page, or reach the 5-minute demo limit. It does not run with the screen locked or app closed.</small></div><span className="secondary">Session only</span></div><div className="setting"><div><b>Multilingual voice AI</b><small>{aiConfigured ? 'Sarvam Saaras v4 transcription and Sarvam chat interpretation are configured on the backend.' : 'Not configured yet. Add SARVAM_API_KEY to the backend .env file and restart the API.'}</small></div><span className="secondary">{aiConfigured ? 'Enabled' : 'Setup needed'}</span></div><div className="setting"><div><b>Voice privacy</b><small>Microphone access starts only after you tap Start Counter and confirm. Usable 15-second clips, including clips that may contain unrelated speech, are sent to Sarvam AI for transcription and classification. Non-business clips are not added to the ledger. Run only where people nearby are informed and have agreed. Provider data handling is subject to Sarvam's policy.</small></div><span className="secondary">Opt-in</span></div><div className="setting"><div><b>Local demo data</b><small>Reset the local JSON store on the backend to the original sample transactions and customers.</small></div><button className="secondary" onClick={resetDemo}><RotateCcw size={15}/> Reset demo</button></div><div className="notice"><AlertCircle size={17}/><span>This build uses local development storage. It is not yet a multi-user cloud deployment and should not be used for real shop accounts.</span></div></section>}
      </div>
    </main>

    {showAdd && <div className="modalback" onClick={() => setShowAdd(false)}><div className="modal" onClick={(event) => event.stopPropagation()}><div className="panelhead"><div><h3>New transaction</h3><p>Record an entry in your books</p></div><button className="iconbtn" onClick={() => setShowAdd(false)}><X size={18}/></button></div><label>Transaction type</label><div className="kindgrid">{(['credit', 'payment', 'sale', 'expense', 'supplier_payment'] as TransactionKind[]).map((option) => <button type="button" className={kind === option ? 'selected' : ''} key={option} onClick={() => setKind(option)}>{option === 'supplier_payment' ? 'Supplier payment' : option[0].toUpperCase() + option.slice(1)}</button>)}</div><label>{kind === 'payment' || kind === 'credit' ? 'Customer name' : kind === 'sale' ? 'Customer / sale label' : kind === 'supplier_payment' ? 'Supplier name' : 'Expense name'}</label><input className="field" value={name} onChange={(event) => setName(event.target.value)} placeholder={kind === 'sale' ? 'Walk-in customer' : kind === 'supplier_payment' ? 'e.g. Sharma Traders' : kind === 'expense' ? 'e.g. Electricity bill' : 'e.g. Ramesh Kumar'}/><label>Amount (₹)</label><input className="field" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00"/><label>Description (optional)</label><input className="field" value={note} onChange={(event) => setNote(event.target.value)} placeholder="What was this for?"/><button className="primary wide" disabled={busy} onClick={async () => { const parsedAmount = Number(amount); if (!name.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) { notify('Enter a name and a valid amount'); return; } setBusy(true); try { await createTransaction({ name: name.trim(), amount: Math.round(parsedAmount * 100) / 100, kind, note: note.trim() || (kind === 'credit' ? 'Credit given' : kind === 'payment' ? 'Payment received' : kind === 'sale' ? 'Cash sale' : kind === 'supplier_payment' ? 'Supplier payment' : 'Business expense'), status: 'posted', source: 'manual' }); setShowAdd(false); setName(''); setAmount(''); setNote(''); } catch (error) { notify(error instanceof Error ? error.message : 'Could not save transaction'); } finally { setBusy(false); } }}><Check size={17}/> {busy ? 'Saving…' : 'Save transaction'}</button><p className="form-footnote">Manual entries are posted immediately. Voice entries are saved as drafts for review.</p></div></div>}

    {showCustomer && <div className="modalback" onClick={() => setShowCustomer(false)}><div className="modal" onClick={(event) => event.stopPropagation()}><div className="panelhead"><div><h3>Add customer</h3><p>Create a customer ledger account</p></div><button className="iconbtn" onClick={() => setShowCustomer(false)}><X size={18}/></button></div><label>Customer name</label><input className="field" value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="e.g. Priya Sharma"/><label>Phone (optional)</label><input className="field" value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="Mobile number"/><label>Opening balance (₹)</label><input className="field" type="number" min="0" step="0.01" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} placeholder="0.00"/><p className="form-footnote">Use the opening balance to enter the amount already owed before using VyaparVoice.</p><button className="primary wide" disabled={busy} onClick={addCustomer}><UserPlus size={16}/> {busy ? 'Saving…' : 'Create customer'}</button></div></div>}
    {mergeSourceId && mergeSourceCustomer && <div className="modalback" onClick={() => { setMergeSourceId(''); setMergeTargetId(''); }}><div className="modal" onClick={(event) => event.stopPropagation()}><div className="panelhead"><div><h3>Merge duplicate customer</h3><p>Move this account into the canonical customer record</p></div><button className="iconbtn" onClick={() => { setMergeSourceId(''); setMergeTargetId(''); }}><X size={18}/></button></div><div className="merge-summary"><b>Account to merge</b><strong>{mergeSourceCustomer.name}</strong><small>Current balance: {money(calculateBalance(mergeSourceCustomer, transactions))}</small></div><label>Customer account to keep</label><select className="field" value={mergeTargetId} onChange={(event) => setMergeTargetId(event.target.value)}>{customers.filter((customer) => customer.id !== mergeSourceId).map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select><p className="form-footnote">All posted, pending and voided entries will be reassigned to the selected account. Its opening balance will include the source account's opening balance. The source account will be removed, and an audit record will be kept.</p><button className="primary wide" disabled={busy || !mergeTargetId} onClick={submitCustomerMerge}>{busy ? 'Merging…' : 'Merge customer accounts'}</button></div></div>}
    {toast && <div className="toast"><Check size={16}/>{toast}</div>}
  </div>;
}

function TxList({ list, onConfirm, onVoid }: { list: Transaction[]; onConfirm: (id: string) => void; onVoid: (id: string) => void }) {
  return <div className="txlist">{list.length === 0 ? <div className="empty">Nothing here yet. Add your first entry.</div> : list.map((transaction) => <div className={`tx ${transaction.status === 'void' ? 'tx-void' : ''}`} key={transaction.id}><div className={`txicon ${transaction.kind}`}>{transaction.kind === 'payment' ? <ArrowDownLeft size={17}/> : transaction.kind === 'expense' || transaction.kind === 'supplier_payment' ? <ArrowUpRight size={17}/> : transaction.kind === 'sale' ? <IndianRupee size={17}/> : <BookOpen size={17}/>}</div><div className="txdesc"><b>{transaction.name}</b><small>{transaction.description || transaction.kind} · {timeLabel(transaction.createdAt)} · {transaction.source === 'voice' ? 'Voice' : 'Manual'}</small></div><div className="txamount"><b className={transaction.kind === 'payment' || transaction.kind === 'sale' ? 'positive' : transaction.kind === 'expense' || transaction.kind === 'supplier_payment' ? 'negative' : ''}>{transaction.kind === 'payment' || transaction.kind === 'sale' ? '+' : '−'}{money(transaction.amount)}</b>{transaction.status !== 'posted' && <span className={`pending ${transaction.status}`}>{transaction.status === 'pending' ? 'Needs review' : 'Voided'}</span>}</div>{transaction.status === 'pending' ? <div className="txbuttons"><button className="confirm" onClick={() => onConfirm(transaction.id)}><Check size={14}/> Confirm</button><button className="undo" title="Void draft" onClick={() => onVoid(transaction.id)}><X size={14}/></button></div> : transaction.status === 'posted' ? <button className="undo" title="Void transaction (keeps audit history)" onClick={() => onVoid(transaction.id)}><Undo2 size={15}/></button> : <span className="void-label">Audit</span>}</div>)}</div>;
}

function Report({ label, value }: { label: string; value: number }) {
  return <div className="report"><small>{label}</small><b>{money(value)}</b></div>;
}

