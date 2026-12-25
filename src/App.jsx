import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Coins,
  ArrowLeftRight,
  Calculator,
  TrendingUp,
  FileText,
  Menu,
  X,
  Wallet,
  ShoppingCart,
  Tag,
  PieChart as PieChartIcon,
  ShieldCheck,
  Mail,
  Lock,
  User,
  LogOut,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  Plus,
  Search,
  Pencil,
  Trash2,
  Eye,
  Upload,
  Sparkles,
  Send,
  Settings,
  Bot
} from 'lucide-react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  sendPasswordResetEmail,
  signOut
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp
} from 'firebase/firestore';

// --- Configuração do Firebase ---
const firebaseConfig = {
  apiKey: "AIzaSyCOkGSUp107sL127L48_0UyzNCdarzQXTc",
  authDomain: "cryptoir-7ca2c.firebaseapp.com",
  projectId: "cryptoir-7ca2c",
  storageBucket: "cryptoir-7ca2c.firebasestorage.app",
  messagingSenderId: "259870637169",
  appId: "1:259870637169:web:e7b1febd77bfe829186fd0",
  measurementId: "G-95SQC40ZW3"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// --- Catálogo Inicial de Criptomoedas ---
const CRYPTO_PRESETS = [
  { name: 'Bitcoin', symbol: 'BTC', type: 'Criptomoeda' },
  { name: 'Ethereum', symbol: 'ETH', type: 'Criptomoeda' },
  { name: 'Solana', symbol: 'SOL', type: 'Criptomoeda' },
  { name: 'Tether', symbol: 'USDT', type: 'Stablecoin' },
  { name: 'USD Coin', symbol: 'USDC', type: 'Stablecoin' },
  { name: 'XRP', symbol: 'XRP', type: 'Criptomoeda' },
  { name: 'BNB', symbol: 'BNB', type: 'Criptomoeda' },
  { name: 'Cardano', symbol: 'ADA', type: 'Criptomoeda' },
  { name: 'Dogecoin', symbol: 'DOGE', type: 'Criptomoeda' },
  { name: 'Outra criptomoeda', symbol: '', type: 'Criptomoeda' }
];

// --- Navegação do Menu Lateral (Apenas o essencial para o IRPF) ---
const MENU_ITEMS = [
  { id: 'dashboard', label: 'Resumo Geral', icon: LayoutDashboard },
  { id: 'criptomoedas', label: 'Minhas Criptomoedas', icon: Coins },
  { id: 'operacoes', label: 'Compras e Vendas', icon: ArrowLeftRight },
  { id: 'preco-medio', label: 'Preço Médio', icon: Calculator },
  { id: 'lucros-prejuizos', label: 'Lucros e Prejuízos', icon: TrendingUp },
  { id: 'imposto-renda', label: 'Imposto de Renda', icon: FileText }
];

// --- Parâmetros Tributários ---
const TAX_RULES_BY_YEAR = {
  default: {
    exemptionLimitBRL: 35000,
    progressiveBrackets: [
      { max: 5000000, rate: 0.15, label: '15%' },
      { max: 10000000, rate: 0.175, label: '17,5%' },
      { max: 30000000, rate: 0.2, label: '20%' },
      { max: Infinity, rate: 0.225, label: '22,5%' }
    ],
    foreignTaxRate: 0.15,
    domesticDarfCode: '4600'
  }
};

function getTaxRules(year) {
  return TAX_RULES_BY_YEAR[year] || TAX_RULES_BY_YEAR.default;
}

function calculateProgressiveCapitalGainTax(gain, rules) {
  if (!gain || gain <= 0) return { tax: 0, effectiveRateLabel: '0%' };
  let remaining = gain;
  let prevMax = 0;
  let totalTax = 0;
  let highestLabel = '15%';

  for (const bracket of rules.progressiveBrackets) {
    if (remaining <= 0) break;
    const bandWidth = bracket.max === Infinity ? remaining : bracket.max - prevMax;
    const taxableInBand = Math.min(remaining, bandWidth);
    totalTax += taxableInBand * bracket.rate;
    remaining -= taxableInBand;
    prevMax = bracket.max;
    highestLabel = bracket.label;
  }

  return { tax: totalTax, effectiveRateLabel: highestLabel };
}

function classifyTaxOrigin(country, custodyType = '') {
  const normalizedCountry = (country || '').trim().toLowerCase();
  const normalizedCustody = (custodyType || '').toLowerCase();

  if (normalizedCustody.includes('particular') || normalizedCustody.includes('autocust')) {
    return {
      regime: 'revisar',
      label: 'Autocustódia / Carteira particular',
      detail: 'Exige análise da origem da operação.'
    };
  }
  if (!normalizedCountry || normalizedCountry === 'brasil' || normalizedCountry === 'br' || normalizedCountry === 'brazil') {
    return {
      regime: 'brasil',
      label: 'Corretora / Instituição Brasileira',
      detail: 'Regime brasileiro de ganho de capital (GCAP) com limite mensal de R$ 35.000.'
    };
  }
  return {
    regime: 'exterior',
    label: `Corretora / Instituição Estrangeira (${country})`,
    detail: 'Aplicação financeira no exterior (Lei nº 14.754/2023) — 15% anual.'
  };
}

function calculateTaxReport(cryptos = [], operations = [], selectedYear = 'todos') {
  const pl = calculateProfitLossReport(cryptos, operations);
  const rules = getTaxRules(selectedYear);

  const cryptoBySymbol = new Map();
  cryptos.forEach((c) => {
    cryptoBySymbol.set((c.symbol || '').toUpperCase(), c);
  });

  const yearSales = pl.sales.filter((s) => selectedYear === 'todos' || s.year === selectedYear);

  const enrichedSales = yearSales.map((s) => {
    const opOriginal = operations.find((o) => o.id === s.id);
    const cryptoInfo = cryptoBySymbol.get(s.cryptoSymbol);
    const country = opOriginal?.exchangeCountry || cryptoInfo?.exchangeCountry || 'Brasil';
    const custody = cryptoInfo?.custodyType || '';
    const origin = classifyTaxOrigin(country, custody);
    return { ...s, country, origin };
  });

  const monthlyMap = new Map();
  enrichedSales.forEach((s) => {
    const monthKey = s.month || 'Sem data';
    if (!monthlyMap.has(monthKey)) {
      monthlyMap.set(monthKey, {
        mes: monthKey,
        brasilTotalVendas: 0,
        brasilLucro: 0,
        brasilPrejuizo: 0,
        exteriorTotalVendas: 0,
        exteriorLucro: 0,
        exteriorPrejuizo: 0
      });
    }
    const m = monthlyMap.get(monthKey);
    if (s.origin.regime === 'exterior') {
      m.exteriorTotalVendas += s.grossSale;
      if (!s.isPending) {
        if (s.profitLoss > 0) m.exteriorLucro += s.profitLoss;
        if (s.profitLoss < 0) m.exteriorPrejuizo += Math.abs(s.profitLoss);
      }
    } else {
      m.brasilTotalVendas += s.grossSale;
      if (!s.isPending) {
        if (s.profitLoss > 0) m.brasilLucro += s.profitLoss;
        if (s.profitLoss < 0) m.brasilPrejuizo += Math.abs(s.profitLoss);
      }
    }
  });

  let totalGanhosIsentosBrasil = 0;
  let totalGanhosTributaveisBrasil = 0;
  let totalImpostoBrasil = 0;

  Array.from(monthlyMap.values()).forEach((m) => {
    const isExempt = m.brasilTotalVendas <= rules.exemptionLimitBRL;
    if (isExempt && m.brasilLucro > 0) {
      totalGanhosIsentosBrasil += m.brasilLucro;
    } else if (!isExempt && m.brasilLucro > 0) {
      totalGanhosTributaveisBrasil += m.brasilLucro;
      const { tax } = calculateProgressiveCapitalGainTax(m.brasilLucro, rules);
      totalImpostoBrasil += tax;
    }
  });

  const foreignGains = enrichedSales
    .filter((s) => s.origin.regime === 'exterior' && !s.isPending && s.profitLoss > 0)
    .reduce((acc, s) => acc + s.profitLoss, 0);
  const foreignLosses = enrichedSales
    .filter((s) => s.origin.regime === 'exterior' && !s.isPending && s.profitLoss < 0)
    .reduce((acc, s) => acc + Math.abs(s.profitLoss), 0);
  const foreignNetResult = foreignGains - foreignLosses;
  const totalImpostoExterior = foreignNetResult > 0 ? foreignNetResult * rules.foreignTaxRate : 0;

  return {
    monthlySummary: Array.from(monthlyMap.values()).sort((a, b) => b.mes.localeCompare(a.mes)),
    totalGanhosIsentosBrasil,
    totalGanhosTributaveisBrasil,
    totalImpostoBrasil,
    foreignGains,
    foreignLosses,
    foreignNetResult,
    totalImpostoExterior,
    impostoTotalEstimado: totalImpostoBrasil + totalImpostoExterior
  };
}

function isDomesticCountry(country) {
  const c = (country || '').trim().toLowerCase();
  return !c || c === 'brasil' || c === 'br' || c === 'brazil';
}

function getOriginBucket(country) {
  return isDomesticCountry(country) ? 'brasil' : 'exterior';
}

function getOriginLabel(bucket) {
  return bucket === 'exterior' ? 'Exterior' : 'Brasil';
}

function calculateYearEndHoldings(cryptos = [], operations = [], selectedYear = '2026') {
  const cutoffDate = `${selectedYear}-12-31`;
  const opsUpToYearEnd = operations.filter((op) => (op.date || '') <= cutoffDate);
  const avgReports = calculateAveragePriceReport(cryptos, opsUpToYearEnd);

  // Calcula também a versão SEM taxas para comparação com o informe da corretora
  const opsWithoutFees = opsUpToYearEnd.map((op) => ({ ...op, fee: 0 }));
  const avgReportsNoFee = calculateAveragePriceReport(cryptos, opsWithoutFees);
  const noFeeByKey = new Map();
  avgReportsNoFee.forEach((r) => {
    noFeeByKey.set(r.key, r.remainingCost);
  });

  const cryptoMeta = new Map();
  cryptos.forEach((c) => {
    const sym = (c.symbol || '').toUpperCase();
    if (sym) cryptoMeta.set(sym, c);
  });

  const holdings = avgReports
    .filter((r) => r.currentQty > 1e-12)
    .map((r) => {
      const meta = cryptoMeta.get(r.symbol) || {};
      const totalCostNoFee = noFeeByKey.get(r.key) ?? r.remainingCost;
      const exchange = r.lastExchange || meta.exchange || (r.originBucket === 'exterior' ? 'Corretora no Exterior' : 'Não informada');
      const country = r.lastCountry || (r.originBucket === 'exterior' ? 'Exterior' : 'Brasil');
      const custody = meta.custodyType || 'Corretora própria';
      const cnpj = r.originBucket === 'brasil' ? (meta.institutionCnpj || '') : '';
      const yearEndLabel = `31/12/${selectedYear}`;

      const descriptionParts = [
        `${formatQty(r.currentQty)} unidades de ${r.name} (${r.symbol})`,
        `adquiridas pelo custo total de ${formatBRL(r.remainingCost)}`,
        `posição em ${yearEndLabel}`,
        `origem: ${r.originLabel} (${exchange} - ${country})`,
        `custódia: ${custody}`
      ];
      if (cnpj) descriptionParts.push(`CNPJ da instituição: ${cnpj}`);

      const warnings = [];
      if (!exchange || exchange === 'Não informada') warnings.push('Instituição não informada');

      return {
        key: r.key,
        symbol: r.symbol,
        name: r.name,
        originBucket: r.originBucket,
        originLabel: r.originLabel,
        qtyYearEnd: r.currentQty,
        totalCost: r.remainingCost,
        totalCostNoFee,
        avgPrice: r.avgPrice,
        exchange,
        country,
        custody,
        cnpj,
        readyDescription: descriptionParts.join(', ') + '.',
        warnings
      };
    });

  const byInstitutionMap = new Map();
  holdings.forEach((h) => {
    const key = `${h.exchange} (${h.country})`;
    if (!byInstitutionMap.has(key)) {
      byInstitutionMap.set(key, {
        institution: h.exchange,
        country: h.country,
        assetsCount: 0,
        totalCost: 0
      });
    }
    const inst = byInstitutionMap.get(key);
    inst.assetsCount += 1;
    inst.totalCost += h.totalCost;
  });

  return {
    holdings,
    totalCostYearEnd: holdings.reduce((acc, h) => acc + h.totalCost, 0),
    totalCostYearEndNoFee: holdings.reduce((acc, h) => acc + h.totalCostNoFee, 0),
    byInstitution: Array.from(byInstitutionMap.values()).sort((a, b) => b.totalCost - a.totalCost)
  };
}

function getAvailableBalance(symbol, operations, excludeOpId = null, exchangeCountry = 'Brasil') {
  const sym = (symbol || '').toUpperCase();
  const targetBucket = getOriginBucket(exchangeCountry);
  return operations.reduce((balance, op) => {
    if (excludeOpId && op.id === excludeOpId) return balance;
    if ((op.cryptoSymbol || '').toUpperCase() !== sym) return balance;
    if (getOriginBucket(op.exchangeCountry) !== targetBucket) return balance;
    const qty = Number(op.quantity) || 0;
    if (op.type === 'Compra' || op.type === 'Recebimento') return balance + qty;
    if (op.type === 'Venda' || op.type === 'Envio') return balance - qty;
    return balance;
  }, 0);
}

function formatBRL(val) {
  return Number(val || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatQty(val) {
  const num = Number(val || 0);
  if (Math.abs(num) < 1e-12) return '0';
  return num.toLocaleString('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 12
  });
}

function typeBadge(type) {
  switch (type) {
    case 'Compra':
      return 'bg-green-50 text-green-700 border-green-200';
    case 'Venda':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'Recebimento':
      return 'bg-blue-50 text-blue-700 border-blue-200';
    case 'Envio':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    default:
      return 'bg-gray-50 text-gray-700 border-gray-200';
  }
}

function calculateAveragePriceReport(cryptos = [], operations = []) {
  const typeOrder = { Compra: 0, Recebimento: 1, Venda: 2, Envio: 3 };
  const chronologicalOps = [...operations].sort((a, b) => {
    const da = `${a.date || ''}T${a.time || '00:00'}`;
    const dbTime = `${b.date || ''}T${b.time || '00:00'}`;
    const cmp = da.localeCompare(dbTime);
    if (cmp !== 0) return cmp;
    const orderA = typeOrder[a.type] ?? 99;
    const orderB = typeOrder[b.type] ?? 99;
    if (orderA !== orderB) return orderA - orderB;
    return (a.id || '').localeCompare(b.id || '');
  });

  const assetMap = new Map();
  chronologicalOps.forEach((op) => {
    const sym = (op.cryptoSymbol || '').toUpperCase();
    if (!sym) return;
    const bucket = getOriginBucket(op.exchangeCountry);
    const key = `${sym}__${bucket}`;
    if (!assetMap.has(key)) {
      assetMap.set(key, {
        key,
        symbol: sym,
        name: op.cryptoName || sym,
        assetType: 'Criptomoeda',
        originBucket: bucket,
        originLabel: getOriginLabel(bucket),
        lastExchange: op.exchange || '',
        lastCountry: op.exchangeCountry || (bucket === 'exterior' ? 'Exterior' : 'Brasil')
      });
    } else if (op.exchange) {
      assetMap.get(key).lastExchange = op.exchange;
      assetMap.get(key).lastCountry = op.exchangeCountry || assetMap.get(key).lastCountry;
    }
  });

  const reports = [];
  assetMap.forEach((asset) => {
    const symOps = chronologicalOps.filter(
      (op) =>
        (op.cryptoSymbol || '').toUpperCase() === asset.symbol &&
        getOriginBucket(op.exchangeCountry) === asset.originBucket
    );
    let runningQty = 0;
    let runningCost = 0;
    let currentAvgPrice = 0;
    let totalInvested = 0;
    let pendingCount = 0;
    const history = [];

    symOps.forEach((op) => {
      const qty = Number(op.quantity) || 0;
      const fee = Number(op.fee) || 0;
      const rawTotal = Number(op.total) || 0;
      const rawUnit = Number(op.unitPrice) || 0;
      const baseValue = rawTotal > 0 ? rawTotal : qty * rawUnit;
      let costDelta = 0;

      if (op.type === 'Compra' || op.type === 'Recebimento') {
        if (baseValue <= 0 && qty > 0) {
          pendingCount += 1;
          runningQty += qty;
          if (runningQty > 0) currentAvgPrice = runningCost / runningQty;
        } else {
          const acquisitionCost = baseValue + fee;
          costDelta = acquisitionCost;
          runningQty += qty;
          runningCost += acquisitionCost;
          totalInvested += acquisitionCost;
          currentAvgPrice = runningQty > 0 ? runningCost / runningQty : 0;
        }
      } else if (op.type === 'Venda' || op.type === 'Envio') {
        const effectiveAvg = runningQty > 0 ? runningCost / runningQty : 0;
        const removedCost = effectiveAvg * qty;
        costDelta = -removedCost;
        runningQty -= qty;
        runningCost -= removedCost;
        if (runningQty <= 1e-12) {
          runningQty = 0;
          runningCost = 0;
          currentAvgPrice = 0;
        } else {
          currentAvgPrice = runningCost / runningQty;
        }
      }

      history.push({
        id: op.id,
        date: op.date,
        type: op.type,
        exchange: op.exchange || '—',
        qtyMoved: qty,
        costDelta,
        remainingQty: runningQty,
        accumulatedCost: runningCost,
        avgPriceAfter: currentAvgPrice
      });
    });

    reports.push({
      key: asset.key,
      symbol: asset.symbol,
      name: asset.name,
      assetType: asset.assetType,
      originBucket: asset.originBucket,
      originLabel: asset.originLabel,
      lastExchange: asset.lastExchange,
      lastCountry: asset.lastCountry,
      currentQty: runningQty,
      totalInvested,
      avgPrice: currentAvgPrice,
      remainingCost: runningCost,
      pendingCount,
      history
    });
  });

  reports.sort((a, b) => {
    const cmp = a.name.localeCompare(b.name);
    if (cmp !== 0) return cmp;
    return a.originBucket.localeCompare(b.originBucket);
  });
  return reports;
}

function calculateProfitLossReport(cryptos = [], operations = []) {
  const typeOrder = { Compra: 0, Recebimento: 1, Venda: 2, Envio: 3 };
  const chronologicalOps = [...operations].sort((a, b) => {
    const da = `${a.date || ''}T${a.time || '00:00'}`;
    const dbTime = `${b.date || ''}T${b.time || '00:00'}`;
    const cmp = da.localeCompare(dbTime);
    if (cmp !== 0) return cmp;
    const orderA = typeOrder[a.type] ?? 99;
    const orderB = typeOrder[b.type] ?? 99;
    if (orderA !== orderB) return orderA - orderB;
    return (a.id || '').localeCompare(b.id || '');
  });

  const stateByKey = new Map();
  const ensureState = (sym, name, bucket) => {
    const key = `${(sym || '').toUpperCase()}__${bucket}`;
    if (!stateByKey.has(key)) {
      stateByKey.set(key, {
        key,
        symbol: (sym || '').toUpperCase(),
        name: name || sym,
        originBucket: bucket,
        qty: 0,
        cost: 0,
        hasUnknownCost: false
      });
    }
    return stateByKey.get(key);
  };

  const sales = [];

  chronologicalOps.forEach((op) => {
    const sym = (op.cryptoSymbol || '').toUpperCase();
    if (!sym) return;
    const bucket = getOriginBucket(op.exchangeCountry);
    const st = ensureState(sym, op.cryptoName, bucket);
    const qty = Number(op.quantity) || 0;
    const fee = Number(op.fee) || 0;
    const rawTotal = Number(op.total) || 0;
    const rawUnit = Number(op.unitPrice) || 0;
    const baseValue = rawTotal > 0 ? rawTotal : qty * rawUnit;

    if (op.type === 'Compra' || op.type === 'Recebimento') {
      if (baseValue <= 0 && qty > 0) {
        st.hasUnknownCost = true;
        st.qty += qty;
      } else {
        st.qty += qty;
        st.cost += baseValue + fee;
      }
    } else if (op.type === 'Envio') {
      if (st.qty > 0) {
        const avg = st.cost / st.qty;
        st.qty -= qty;
        st.cost -= avg * qty;
        if (st.qty <= 1e-12) {
          st.qty = 0;
          st.cost = 0;
          st.hasUnknownCost = false;
        }
      }
    } else if (op.type === 'Venda') {
      const avgPriceUsed = st.qty > 0 ? st.cost / st.qty : 0;
      const acquisitionCost = avgPriceUsed * qty;
      const grossSale = baseValue;
      const netSale = grossSale - fee;
      const isPending = st.qty <= 0 || (st.cost <= 0 && st.hasUnknownCost);
      const profitLoss = isPending ? 0 : netSale - acquisitionCost;

      sales.push({
        id: op.id,
        date: op.date || '',
        time: op.time || '',
        year: (op.date || '').slice(0, 4) || 'Sem data',
        month: (op.date || '').slice(0, 7) || 'Sem data',
        cryptoSymbol: sym,
        cryptoName: st.name || op.cryptoName || sym,
        originBucket: bucket,
        originLabel: getOriginLabel(bucket),
        exchange: op.exchange || 'Não informada',
        quantitySold: qty,
        avgPriceUsed,
        grossSale,
        fee,
        acquisitionCost,
        profitLoss,
        isPending
      });

      st.qty -= qty;
      st.cost -= acquisitionCost;
      if (st.qty <= 1e-12) {
        st.qty = 0;
        st.cost = 0;
        st.hasUnknownCost = false;
      }
    }
  });

  sales.sort((a, b) => `${b.date}T${b.time || '00:00'}`.localeCompare(`${a.date}T${a.time || '00:00'}`));

  const validSales = sales.filter((s) => !s.isPending);
  const totalProfit = validSales.filter((s) => s.profitLoss > 0).reduce((acc, s) => acc + s.profitLoss, 0);
  const totalLoss = validSales.filter((s) => s.profitLoss < 0).reduce((acc, s) => acc + Math.abs(s.profitLoss), 0);
  const netResult = totalProfit - totalLoss;
  const totalAcquisitionCost = validSales.reduce((acc, s) => acc + s.acquisitionCost, 0);
  const profitabilityPct = totalAcquisitionCost > 0 ? (netResult / totalAcquisitionCost) * 100 : 0;

  return { sales, totalProfit, totalLoss, netResult, profitabilityPct };
}

function getAuthErrorMessage(code) {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha incorretos.';
    case 'auth/email-already-in-use':
      return 'Este e-mail já está cadastrado.';
    case 'auth/invalid-email':
      return 'Informe um e-mail válido.';
    case 'auth/weak-password':
      return 'A senha deve ter pelo menos 6 caracteres.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';
    default:
      return 'Ocorreu um erro na autenticação. Tente novamente.';
  }
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [cryptos, setCryptos] = useState([]);
  const [cryptosLoading, setCryptosLoading] = useState(false);
  const [cryptosError, setCryptosError] = useState('');

  const [operations, setOperations] = useState([]);
  const [opsLoading, setOpsLoading] = useState(false);
  const [opsError, setOpsError] = useState('');

  const [darfs, setDarfs] = useState([]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthChecking(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setCryptos([]);
      return;
    }
    setCryptosLoading(true);
    setCryptosError('');
    const unsubscribe = onSnapshot(
      collection(db, 'users', user.uid, 'criptomoedas'),
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        setCryptos(list);
        setCryptosLoading(false);
      },
      () => {
        setCryptosError('Não foi possível carregar suas criptomoedas.');
        setCryptosLoading(false);
      }
    );
    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!user) {
      setOperations([]);
      return;
    }
    setOpsLoading(true);
    setOpsError('');
    const unsubscribe = onSnapshot(
      collection(db, 'users', user.uid, 'operacoes'),
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => `${b.date || ''}T${b.time || '00:00'}`.localeCompare(`${a.date || ''}T${a.time || '00:00'}`));
        setOperations(list);
        setOpsLoading(false);
      },
      () => {
        setOpsError('Não foi possível carregar o histórico de operações.');
        setOpsLoading(false);
      }
    );
    return () => unsubscribe();
  }, [user]);

  useEffect(() => {
    if (!user) {
      setDarfs([]);
      return;
    }
    const unsubscribe = onSnapshot(
      collection(db, 'users', user.uid, 'darfs'),
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (b.period || '').localeCompare(a.period || ''));
        setDarfs(list);
      }
    );
    return () => unsubscribe();
  }, [user]);

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setActiveTab('dashboard');
      setSidebarOpen(false);
    } catch (err) {
      console.error('Erro ao sair:', err);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F5F5F7] flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#820AD1] to-[#5A0693] flex items-center justify-center text-white font-bold text-lg shadow-md mb-4 animate-pulse">
          IR
        </div>
        <p className="text-sm font-medium text-gray-600">Verificando sessão...</p>
      </div>
    );
  }

  if (!user) return <AuthScreen />;

  const currentMenu = MENU_ITEMS.find((item) => item.id === activeTab) || MENU_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1F2937] flex flex-col lg:flex-row font-sans">
      <MobileHeader sidebarOpen={sidebarOpen} onToggle={() => setSidebarOpen((prev) => !prev)} />
      <Sidebar
        items={MENU_ITEMS}
        activeTab={activeTab}
        sidebarOpen={sidebarOpen}
        user={user}
        onLogout={handleLogout}
        onSelect={(id) => {
          setActiveTab(id);
          setSidebarOpen(false);
        }}
        onClose={() => setSidebarOpen(false)}
      />

      <main className="flex-1 p-4 md:p-8 overflow-y-auto max-w-7xl mx-auto w-full">
        <header className="mb-6">
          <h2 className="text-2xl font-bold text-gray-900">{currentMenu.label}</h2>
          <p className="text-sm text-gray-500">
            CryptoIR • Organização e Declaração de Imposto de Renda de Criptomoedas
          </p>
        </header>

        {activeTab === 'dashboard' && <DashboardView cryptos={cryptos} operations={operations} />}
        {activeTab === 'criptomoedas' && (
          <MyCryptosView user={user} cryptos={cryptos} loading={cryptosLoading} error={cryptosError} />
        )}
        {activeTab === 'operacoes' && (
          <OperationsView user={user} cryptos={cryptos} operations={operations} loading={opsLoading} error={opsError} />
        )}
        {activeTab === 'preco-medio' && (
          <AveragePriceView cryptos={cryptos} operations={operations} loading={cryptosLoading || opsLoading} />
        )}
        {activeTab === 'lucros-prejuizos' && (
          <ProfitLossView cryptos={cryptos} operations={operations} loading={cryptosLoading || opsLoading} />
        )}
        {activeTab === 'imposto-renda' && (
          <IncomeTaxView user={user} cryptos={cryptos} operations={operations} darfs={darfs} loading={cryptosLoading || opsLoading} />
        )}
      </main>

      <AIAssistantWidget cryptos={cryptos} operations={operations} />
    </div>
  );
}

// --- Cabeçalho Mobile ---
function MobileHeader({ sidebarOpen, onToggle }) {
  return (
    <div className="lg:hidden bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between sticky top-0 z-30">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#820AD1] to-[#5A0693] flex items-center justify-center text-white font-bold text-xs">
          IR
        </div>
        <span className="font-bold text-[#5A0693] text-sm">CryptoIR</span>
      </div>
      <button
        type="button"
        onClick={onToggle}
        className="p-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50"
        aria-label="Alternar menu"
      >
        {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
      </button>
    </div>
  );
}

// --- Menu Lateral ---
function Sidebar({ items, activeTab, sidebarOpen, user, onLogout, onSelect, onClose }) {
  return (
    <>
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-30 lg:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-white border-r border-gray-200 flex flex-col justify-between transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-5 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#820AD1] to-[#5A0693] flex items-center justify-center text-white font-bold text-sm shadow-sm">
              IR
            </div>
            <div>
              <h1 className="text-base font-bold text-[#5A0693] leading-tight">CryptoIR</h1>
              <p className="text-[11px] text-gray-500">IRPF Criptomoedas</p>
            </div>
          </div>

          <nav className="space-y-1">
            {items.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                    isActive
                      ? 'bg-purple-50 text-[#5A0693] font-semibold'
                      : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-gray-100 space-y-3">
          <div className="px-2">
            <p className="text-xs font-semibold text-gray-900 truncate">
              {user?.displayName || 'Usuário'}
            </p>
            <p className="text-[11px] text-gray-500 truncate">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sair</span>
          </button>
        </div>
      </aside>
    </>
  );
}

// --- Módulo: Resumo Geral ---
function DashboardView({ cryptos = [], operations = [] }) {
  const avgReports = calculateAveragePriceReport(cryptos, operations);
  const plReport = calculateProfitLossReport(cryptos, operations);

  const brasilCost = avgReports
    .filter((r) => r.originBucket === 'brasil')
    .reduce((acc, r) => acc + r.remainingCost, 0);
  const exteriorCost = avgReports
    .filter((r) => r.originBucket === 'exterior')
    .reduce((acc, r) => acc + r.remainingCost, 0);

  const buyCount = operations.filter((o) => o.type === 'Compra').length;
  const sellCount = operations.filter((o) => o.type === 'Venda').length;

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Custo no Brasil"
          value={formatBRL(brasilCost)}
          subtitle="Nubank / corretoras BR"
          icon={Wallet}
          tone="purple"
        />
        <KpiCard
          title="Custo no Exterior"
          value={formatBRL(exteriorCost)}
          subtitle="Binance / corretoras fora"
          icon={PieChartIcon}
          tone="gray"
        />
        <KpiCard
          title="Compras Registradas"
          value={String(buyCount)}
          subtitle={`${operations.length} operação(ões) no total`}
          icon={ShoppingCart}
          tone="purple"
        />
        <KpiCard
          title="Resultado em Vendas"
          value={formatBRL(plReport.netResult)}
          subtitle={`${sellCount} venda(s) realizadas`}
          icon={Tag}
          tone="gray"
        />
      </section>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5">
        <h3 className="text-sm font-bold text-gray-900 mb-3">Resumo por Origem</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-purple-50/60 border border-purple-100">
            <p className="font-semibold text-[#5A0693]">Brasil (Regime GCAP)</p>
            <p className="text-gray-600 mt-1">
              Custo acumulado em carteira: <strong>{formatBRL(brasilCost)}</strong>
            </p>
          </div>
          <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-100">
            <p className="font-semibold text-amber-900">Exterior (Lei nº 14.754/2023)</p>
            <p className="text-gray-600 mt-1">
              Custo acumulado em carteira: <strong>{formatBRL(exteriorCost)}</strong>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

// --- Módulo: Minhas Criptomoedas ---
function MyCryptosView({ user, cryptos = [], loading, error }) {
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('');
  const [exchange, setExchange] = useState('Nubank');
  const [exchangeCountry, setExchangeCountry] = useState('Brasil');
  const [custodyType, setCustodyType] = useState('Corretora própria');
  const [saving, setSaving] = useState(false);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!name.trim() || !symbol.trim()) return;
    setSaving(true);
    try {
      await addDoc(collection(db, 'users', user.uid, 'criptomoedas'), {
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        exchange: exchange.trim() || 'Nubank',
        exchangeCountry: exchangeCountry.trim() || 'Brasil',
        custodyType,
        createdAt: serverTimestamp()
      });
      setName('');
      setSymbol('');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    await deleteDoc(doc(db, 'users', user.uid, 'criptomoedas', id));
  };

  if (loading) return <div className="bg-white rounded-2xl p-10 text-center text-sm text-gray-500">Carregando...</div>;
  if (error) return <div className="bg-white rounded-2xl p-10 text-center text-sm text-red-600">{error}</div>;

  return (
    <div className="space-y-6">
      <form onSubmit={handleAdd} className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-3">
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nome (ex: Solana)"
          className="px-3 py-2 rounded-xl border text-xs"
          required
        />
        <input
          type="text"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          placeholder="Sigla (ex: SOL)"
          className="px-3 py-2 rounded-xl border text-xs uppercase"
          required
        />
        <input
          type="text"
          value={exchange}
          onChange={(e) => setExchange(e.target.value)}
          placeholder="Corretora"
          className="px-3 py-2 rounded-xl border text-xs"
        />
        <input
          type="text"
          value={exchangeCountry}
          onChange={(e) => setExchangeCountry(e.target.value)}
          placeholder="País (Brasil / Exterior)"
          className="px-3 py-2 rounded-xl border text-xs"
        />
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-[#820AD1] text-white text-xs font-semibold hover:bg-[#5A0693]"
        >
          {saving ? 'Salvando...' : 'Adicionar'}
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-gray-50 border-b text-[11px] font-semibold uppercase text-gray-500">
              <th className="py-3 px-4">Ativo</th>
              <th className="py-3 px-4">Corretora</th>
              <th className="py-3 px-4">País</th>
              <th className="py-3 px-4 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {cryptos.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-gray-500">
                  Nenhuma criptomoeda cadastrada ainda.
                </td>
              </tr>
            ) : (
              cryptos.map((c) => (
                <tr key={c.id} className="hover:bg-gray-50">
                  <td className="py-3 px-4 font-semibold text-gray-900">
                    {c.name} ({c.symbol})
                  </td>
                  <td className="py-3 px-4">{c.exchange || '—'}</td>
                  <td className="py-3 px-4">{c.exchangeCountry || 'Brasil'}</td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleDelete(c.id)}
                      className="p-1.5 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50"
                      title="Excluir"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// --- Módulo: Compras e Vendas ---
function OperationsView({ user, cryptos = [], operations = [], loading, error }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState('todos');
  const [filterOrigin, setFilterOrigin] = useState('todos');
  const [showForm, setShowForm] = useState(false);
  const [showImportPdf, setShowImportPdf] = useState(false);
  const [editingOp, setEditingOp] = useState(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const [type, setType] = useState('Compra');
  const [cryptoSymbol, setCryptoSymbol] = useState('SOL');
  const [cryptoName, setCryptoName] = useState('Solana');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState('12:00');
  const [quantity, setQuantity] = useState('');
  const [total, setTotal] = useState('');
  const [fee, setFee] = useState('0');
  const [exchange, setExchange] = useState('Nubank');
  const [exchangeCountry, setExchangeCountry] = useState('Brasil');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const openNewForm = () => {
    setEditingOp(null);
    setType('Compra');
    setCryptoSymbol('SOL');
    setCryptoName('Solana');
    setDate(new Date().toISOString().slice(0, 10));
    setTime('12:00');
    setQuantity('');
    setTotal('');
    setFee('0');
    setExchange('Nubank');
    setExchangeCountry('Brasil');
    setFormError('');
    setShowForm(true);
  };

  const openEditForm = (op) => {
    setEditingOp(op);
    setType(op.type || 'Compra');
    setCryptoSymbol(op.cryptoSymbol || 'SOL');
    setCryptoName(op.cryptoName || op.cryptoSymbol || 'Solana');
    setDate(op.date || new Date().toISOString().slice(0, 10));
    setTime(op.time || '12:00');
    setQuantity(String(op.quantity ?? ''));
    setTotal(String(op.total ?? ''));
    setFee(String(op.fee ?? '0'));
    setExchange(op.exchange || 'Nubank');
    setExchangeCountry(op.exchangeCountry || 'Brasil');
    setFormError('');
    setShowForm(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');
    const qtyNum = parseFloat(String(quantity).replace(',', '.'));
    const totalNum = parseFloat(String(total).replace(',', '.')) || 0;
    const feeNum = parseFloat(String(fee).replace(',', '.')) || 0;

    if (Number.isNaN(qtyNum) || qtyNum <= 0) {
      return setFormError('Informe uma quantidade válida maior que zero.');
    }

    if (type === 'Venda' || type === 'Envio') {
      const available = getAvailableBalance(
        cryptoSymbol,
        operations,
        editingOp?.id || null,
        exchangeCountry
      );
      if (qtyNum > available + 1e-12) {
        return setFormError(
          `Saldo disponível (${getOriginLabel(getOriginBucket(exchangeCountry))}): ${formatQty(available)} ${cryptoSymbol}.`
        );
      }
    }

    setSaving(true);
    try {
      const payload = {
        type,
        cryptoSymbol: (cryptoSymbol || '').toUpperCase(),
        cryptoName: cryptoName || cryptoSymbol,
        date,
        time,
        quantity: qtyNum,
        unitPrice: qtyNum > 0 ? totalNum / qtyNum : 0,
        total: totalNum,
        fee: feeNum,
        exchange: exchange.trim() || 'Nubank',
        exchangeCountry: exchangeCountry.trim() || 'Brasil'
      };
      if (editingOp) {
        await updateDoc(doc(db, 'users', user.uid, 'operacoes', editingOp.id), payload);
      } else {
        await addDoc(collection(db, 'users', user.uid, 'operacoes'), {
          ...payload,
          userId: user.uid,
          createdAt: serverTimestamp()
        });
      }
      setShowForm(false);
    } catch (err) {
      setFormError('Erro ao salvar operação.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    await deleteDoc(doc(db, 'users', user.uid, 'operacoes', id));
  };

  const handleClearAll = async () => {
    setClearingAll(true);
    try {
      for (const op of operations) {
        await deleteDoc(doc(db, 'users', user.uid, 'operacoes', op.id));
      }
      setConfirmClearAll(false);
    } finally {
      setClearingAll(false);
    }
  };

  const handleImportPdfOperations = async (parsedOps) => {
    for (const op of parsedOps) {
      await addDoc(collection(db, 'users', user.uid, 'operacoes'), {
        ...op,
        userId: user.uid,
        createdAt: serverTimestamp()
      });
    }
    setShowImportPdf(false);
  };

  const filteredOps = operations.filter((op) => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (op.cryptoName || '').toLowerCase().includes(q) ||
      (op.cryptoSymbol || '').toLowerCase().includes(q) ||
      (op.exchange || '').toLowerCase().includes(q);
    const matchesType = filterType === 'todos' || op.type === filterType;
    const matchesOrigin =
      filterOrigin === 'todos' || getOriginBucket(op.exchangeCountry) === filterOrigin;
    return matchesSearch && matchesType && matchesOrigin;
  });

  if (loading) return <div className="bg-white rounded-2xl p-10 text-center text-sm text-gray-500">Carregando...</div>;
  if (error) return <div className="bg-white rounded-2xl p-10 text-center text-sm text-red-600">{error}</div>;

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-gray-900">Compras e Vendas</h3>
          <p className="text-xs text-gray-500">Gerencie seu histórico de operações e importe extratos em PDF.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {operations.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-semibold flex items-center gap-1.5 hover:bg-red-100"
            >
              <Trash2 className="w-4 h-4" />
              Apagar Tudo
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowImportPdf(true)}
            className="px-3.5 py-2 rounded-xl border border-purple-200 bg-purple-50 text-[#5A0693] text-xs font-semibold flex items-center gap-1.5 hover:bg-purple-100"
          >
            <Upload className="w-4 h-4" />
            Importar PDF (NuCripto)
          </button>
          <button
            type="button"
            onClick={openNewForm}
            className="px-4 py-2 rounded-xl bg-[#820AD1] text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-[#5A0693]"
          >
            <Plus className="w-4 h-4" />
            Nova Operação
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar cripto ou corretora..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 text-xs"
          />
        </div>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white"
        >
          <option value="todos">Todos os tipos</option>
          <option value="Compra">Compra</option>
          <option value="Venda">Venda</option>
          <option value="Recebimento">Recebimento</option>
          <option value="Envio">Envio</option>
        </select>
        <select
          value={filterOrigin}
          onChange={(e) => setFilterOrigin(e.target.value)}
          className="px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white"
        >
          <option value="todos">Todas as origens</option>
          <option value="brasil">Brasil</option>
          <option value="exterior">Exterior</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-gray-50 border-b text-[11px] font-semibold uppercase text-gray-500">
              <th className="py-3 px-4">Data</th>
              <th className="py-3 px-4">Tipo</th>
              <th className="py-3 px-4">Ativo</th>
              <th className="py-3 px-4">Corretora / Origem</th>
              <th className="py-3 px-4 text-right">Qtd.</th>
              <th className="py-3 px-4 text-right">Total (R$)</th>
              <th className="py-3 px-4 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filteredOps.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-gray-500">
                  Nenhuma operação encontrada.
                </td>
              </tr>
            ) : (
              filteredOps.map((op) => {
                const bucket = getOriginBucket(op.exchangeCountry);
                return (
                  <tr key={op.id} className="hover:bg-gray-50">
                    <td className="py-3 px-4">{op.date || '—'}</td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${typeBadge(op.type)}`}>
                        {op.type}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold">{op.cryptoName || op.cryptoSymbol} ({op.cryptoSymbol})</td>
                    <td className="py-3 px-4">
                      <span>{op.exchange || '—'}</span>{' '}
                      <span className="text-gray-400">({getOriginLabel(bucket)})</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono">{formatQty(op.quantity)}</td>
                    <td className="py-3 px-4 text-right font-semibold">{formatBRL(op.total)}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditForm(op)}
                        className="p-1.5 rounded-lg text-gray-500 hover:text-[#5A0693] hover:bg-purple-50"
                        title="Editar"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(op.id)}
                        className="p-1.5 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50"
                        title="Excluir"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-2xl border border-gray-200 shadow-xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-base font-bold text-gray-900">
                {editingOp ? 'Editar Operação' : 'Nova Operação'}
              </h4>
              <button type="button" onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            {formError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">{formError}</div>
            )}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <select value={type} onChange={(e) => setType(e.target.value)} className="px-3 py-2 rounded-xl border border-gray-200">
                <option value="Compra">Compra</option>
                <option value="Venda">Venda</option>
                <option value="Recebimento">Recebimento</option>
                <option value="Envio">Envio</option>
              </select>
              <input type="text" value={cryptoSymbol} onChange={(e) => setCryptoSymbol(e.target.value.toUpperCase())} placeholder="Sigla (ex: BTC)" className="px-3 py-2 rounded-xl border border-gray-200 uppercase" required />
              <input type="text" value={cryptoName} onChange={(e) => setCryptoName(e.target.value)} placeholder="Nome (ex: Bitcoin)" className="px-3 py-2 rounded-xl border border-gray-200" />
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 rounded-xl border border-gray-200" required />
              <input type="text" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="Quantidade" className="px-3 py-2 rounded-xl border border-gray-200" required />
              <input type="text" value={total} onChange={(e) => setTotal(e.target.value)} placeholder="Valor Total (R$)" className="px-3 py-2 rounded-xl border border-gray-200" />
              <input type="text" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="Taxa (R$)" className="px-3 py-2 rounded-xl border border-gray-200" />
              <input type="text" value={exchange} onChange={(e) => setExchange(e.target.value)} placeholder="Corretora" className="px-3 py-2 rounded-xl border border-gray-200" />
              <input type="text" value={exchangeCountry} onChange={(e) => setExchangeCountry(e.target.value)} placeholder="País (Brasil / Exterior)" className="col-span-2 px-3 py-2 rounded-xl border border-gray-200" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowForm(false)} className="px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700">
                Cancelar
              </button>
              <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#820AD1] text-white text-xs font-semibold hover:bg-[#5A0693]">
                {saving ? 'Salvando...' : 'Salvar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmClearAll && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-xl w-full max-w-sm p-6 space-y-4">
            <h4 className="text-base font-bold text-gray-900">Apagar todas as operações?</h4>
            <p className="text-xs text-gray-600">
              Tem certeza que deseja excluir todas as {operations.length} operações? Essa ação não pode ser desfeita.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmClearAll(false)} className="px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700">
                Cancelar
              </button>
              <button type="button" disabled={clearingAll} onClick={handleClearAll} className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700">
                {clearingAll ? 'Apagando...' : 'Sim, apagar tudo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showImportPdf && (
        <ImportPDFModal
          existingOperations={operations}
          onClose={() => setShowImportPdf(false)}
          onImport={handleImportPdfOperations}
        />
      )}
    </div>
  );
}

// --- Módulo: Preço Médio ---
function AveragePriceView({ cryptos = [], operations = [], loading }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterOrigin, setFilterOrigin] = useState('todos');
  const [onlyWithBalance, setOnlyWithBalance] = useState(false);

  if (loading) {
    return <div className="bg-white rounded-2xl p-10 text-center text-sm text-gray-500">Carregando...</div>;
  }

  const reports = calculateAveragePriceReport(cryptos, operations);

  const filtered = reports.filter((r) => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (r.name || '').toLowerCase().includes(q) ||
      (r.symbol || '').toLowerCase().includes(q);
    const matchesOrigin = filterOrigin === 'todos' || r.originBucket === filterOrigin;
    const matchesBalance = !onlyWithBalance || r.currentQty > 1e-12;
    return matchesSearch && matchesOrigin && matchesBalance;
  });

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar ativo ou sigla..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 text-xs"
          />
        </div>
        <select
          value={filterOrigin}
          onChange={(e) => setFilterOrigin(e.target.value)}
          className="px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white"
        >
          <option value="todos">Todas as origens</option>
          <option value="brasil">Brasil</option>
          <option value="exterior">Exterior</option>
        </select>
        <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer select-none px-2">
          <input
            type="checkbox"
            checked={onlyWithBalance}
            onChange={(e) => setOnlyWithBalance(e.target.checked)}
            className="rounded border-gray-300 text-[#820AD1] focus:ring-[#820AD1]"
          />
          <span>Somente ativos com saldo em carteira</span>
        </label>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-x-auto">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-bold text-gray-900">
            Preço Médio por Ativo
          </h3>
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-gray-50 border-b text-[11px] font-semibold uppercase text-gray-500">
              <th className="py-3 px-4">Ativo</th>
              <th className="py-3 px-4">Origem</th>
              <th className="py-3 px-4 text-right">Qtd. Atual</th>
              <th className="py-3 px-4 text-right">Preço Médio</th>
              <th className="py-3 px-4 text-right">Custo Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-gray-500">
                  Nenhum ativo encontrado para os filtros selecionados.
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.key} className="hover:bg-gray-50">
                  <td className="py-3 px-4 font-semibold text-gray-900">
                    {r.name} ({r.symbol})
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        r.originBucket === 'exterior'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-purple-50 text-[#5A0693] border-purple-200'
                      }`}
                    >
                      {r.originLabel}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono">{formatQty(r.currentQty)}</td>
                  <td className="py-3 px-4 text-right">{formatBRL(r.avgPrice)}</td>
                  <td className="py-3 px-4 text-right font-bold text-gray-900">
                    {formatBRL(r.remainingCost)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// --- Módulo: Lucros e Prejuízos ---
function ProfitLossView({ cryptos = [], operations = [], loading }) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterOrigin, setFilterOrigin] = useState('todos');
  const [selectedYear, setSelectedYear] = useState('todos');

  if (loading) {
    return <div className="bg-white rounded-2xl p-10 text-center text-sm text-gray-500">Carregando...</div>;
  }

  const pl = calculateProfitLossReport(cryptos, operations);
  const years = Array.from(new Set(pl.sales.map((s) => s.year).filter((y) => y && y !== 'Sem data'))).sort(
    (a, b) => b.localeCompare(a)
  );

  const filteredSales = pl.sales.filter((s) => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (s.cryptoName || '').toLowerCase().includes(q) ||
      (s.cryptoSymbol || '').toLowerCase().includes(q) ||
      (s.exchange || '').toLowerCase().includes(q);
    const matchesOrigin = filterOrigin === 'todos' || s.originBucket === filterOrigin;
    const matchesYear = selectedYear === 'todos' || s.year === selectedYear;
    return matchesSearch && matchesOrigin && matchesYear;
  });

  const validFiltered = filteredSales.filter((s) => !s.isPending);
  const totalProfit = validFiltered.filter((s) => s.profitLoss > 0).reduce((acc, s) => acc + s.profitLoss, 0);
  const totalLoss = validFiltered.filter((s) => s.profitLoss < 0).reduce((acc, s) => acc + Math.abs(s.profitLoss), 0);
  const netResult = totalProfit - totalLoss;

  return (
    <div className="space-y-6">
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          title="Total de Lucros"
          value={formatBRL(totalProfit)}
          subtitle="Soma das vendas com ganho"
          icon={TrendingUp}
          tone="purple"
        />
        <KpiCard
          title="Total de Prejuízos"
          value={formatBRL(totalLoss)}
          subtitle="Soma das vendas com perda"
          icon={AlertCircle}
          tone="gray"
        />
        <KpiCard
          title="Resultado Líquido"
          value={formatBRL(netResult)}
          subtitle="Lucros menos prejuízos"
          icon={PieChartIcon}
          tone="purple"
        />
      </section>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar ativo ou corretora..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-gray-200 text-xs"
          />
        </div>
        <select
          value={filterOrigin}
          onChange={(e) => setFilterOrigin(e.target.value)}
          className="px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white"
        >
          <option value="todos">Todas as origens</option>
          <option value="brasil">Brasil</option>
          <option value="exterior">Exterior</option>
        </select>
        <select
          value={selectedYear}
          onChange={(e) => setSelectedYear(e.target.value)}
          className="px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white"
        >
          <option value="todos">Todos os anos</option>
          {years.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-x-auto">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-bold text-gray-900">Histórico de Lucros e Prejuízos por Venda</h3>
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-gray-50 border-b text-[11px] font-semibold uppercase text-gray-500">
              <th className="py-3 px-4">Data</th>
              <th className="py-3 px-4">Ativo</th>
              <th className="py-3 px-4">Origem</th>
              <th className="py-3 px-4 text-right">Qtd. Vendida</th>
              <th className="py-3 px-4 text-right">Valor Venda</th>
              <th className="py-3 px-4 text-right">Custo Aquisição</th>
              <th className="py-3 px-4 text-right">Resultado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {filteredSales.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-gray-500">
                  Nenhuma venda encontrada para os filtros selecionados.
                </td>
              </tr>
            ) : (
              filteredSales.map((s) => (
                <tr key={s.id} className="hover:bg-gray-50">
                  <td className="py-3 px-4">{s.date || '—'}</td>
                  <td className="py-3 px-4 font-semibold">{s.cryptoName} ({s.cryptoSymbol})</td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                        s.originBucket === 'exterior'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-purple-50 text-[#5A0693] border-purple-200'
                      }`}
                    >
                      {s.originLabel}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono">{formatQty(s.quantitySold)}</td>
                  <td className="py-3 px-4 text-right">{formatBRL(s.grossSale)}</td>
                  <td className="py-3 px-4 text-right">{formatBRL(s.acquisitionCost)}</td>
                  <td
                    className={`py-3 px-4 text-right font-bold ${
                      s.isPending
                        ? 'text-amber-600'
                        : s.profitLoss > 0
                        ? 'text-green-600'
                        : s.profitLoss < 0
                        ? 'text-red-600'
                        : 'text-gray-600'
                    }`}
                  >
                    {s.isPending ? 'Sem custo' : formatBRL(s.profitLoss)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// --- Módulo: Imposto de Renda ---
function IncomeTaxView({ user, cryptos = [], operations = [], darfs = [], loading }) {
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()));
  const [copiedKey, setCopiedKey] = useState(null);

  if (loading) {
    return <div className="bg-white rounded-2xl p-10 text-center text-sm text-gray-500">Carregando...</div>;
  }

  const availableYears = Array.from(
    new Set([
      String(new Date().getFullYear()),
      ...operations.map((o) => (o.date || '').slice(0, 4)).filter(Boolean)
    ])
  ).sort((a, b) => b.localeCompare(a));

  const taxReport = calculateTaxReport(cryptos, operations, selectedYear);
  const yearEnd = calculateYearEndHoldings(cryptos, operations, selectedYear);

  const handleCopy = (key, text) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-gray-900">Apuração de Imposto de Renda</h3>
          <p className="text-xs text-gray-500">
            Cálculo separado por regime: Brasil (GCAP / isenção mensal R$ 35 mil) e Exterior (15% anual).
          </p>
        </div>
        <select
          value={selectedYear}
          onChange={(e) => setSelectedYear(e.target.value)}
          className="px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-semibold bg-white"
        >
          {availableYears.map((y) => (
            <option key={y} value={y}>Ano-calendário {y}</option>
          ))}
        </select>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Imposto Estimado"
          value={formatBRL(taxReport.impostoTotalEstimado)}
          subtitle={`BR: ${formatBRL(taxReport.totalImpostoBrasil)} | Ext: ${formatBRL(taxReport.totalImpostoExterior)}`}
          icon={ShieldCheck}
          tone="purple"
        />
        <KpiCard
          title="Ganhos Isentos (BR)"
          value={formatBRL(taxReport.totalGanhosIsentosBrasil)}
          subtitle="Vendas <= R$ 35.000/mês"
          icon={CheckCircle2}
          tone="gray"
        />
        <KpiCard
          title="Tributáveis (BR)"
          value={formatBRL(taxReport.totalGanhosTributaveisBrasil)}
          subtitle="Vendas > R$ 35.000/mês"
          icon={TrendingUp}
          tone="gray"
        />
        <KpiCard
          title="Resultado Exterior"
          value={formatBRL(taxReport.foreignNetResult)}
          subtitle="Base anual (Lei 14.754/2023)"
          icon={FileText}
          tone="purple"
        />
      </section>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-x-auto">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-bold text-gray-900">
            Lucros e Prejuízos Mensais em {selectedYear}
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Resumo mensal separado entre Brasil (isenção até R$ 35.000/mês em vendas) e Exterior (apuração anual).
          </p>
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-gray-50 border-b text-[11px] font-semibold uppercase text-gray-500">
              <th className="py-3 px-4">Mês</th>
              <th className="py-3 px-4 text-right">Vendas (BR)</th>
              <th className="py-3 px-4 text-right">Lucro (BR)</th>
              <th className="py-3 px-4 text-right">Prejuízo (BR)</th>
              <th className="py-3 px-4 text-center">Status (BR)</th>
              <th className="py-3 px-4 text-right">Lucro (Ext)</th>
              <th className="py-3 px-4 text-right">Prejuízo (Ext)</th>
              <th className="py-3 px-4 text-right">Resultado Líquido</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {taxReport.monthlySummary.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-gray-500">
                  Nenhuma venda registrada em {selectedYear}.
                </td>
              </tr>
            ) : (
              taxReport.monthlySummary.map((m) => {
                const isExemptBR = m.brasilTotalVendas <= 35000;
                const netMonth =
                  (m.brasilLucro - m.brasilPrejuizo) +
                  (m.exteriorLucro - m.exteriorPrejuizo);
                const [yr, mo] = m.mes.includes('-') ? m.mes.split('-') : [m.mes, ''];
                const mesFormatado = mo ? `${mo}/${yr}` : m.mes;

                return (
                  <tr key={m.mes} className="hover:bg-gray-50">
                    <td className="py-3 px-4 font-semibold text-gray-900">{mesFormatado}</td>
                    <td className="py-3 px-4 text-right">{formatBRL(m.brasilTotalVendas)}</td>
                    <td className="py-3 px-4 text-right font-semibold text-green-600">
                      {formatBRL(m.brasilLucro)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-red-600">
                      {formatBRL(m.brasilPrejuizo)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {isExemptBR ? (
                        <span className="px-2 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-200 text-[10px] font-semibold">
                          Isento
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                          Tributável
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-green-600">
                      {formatBRL(m.exteriorLucro)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-red-600">
                      {formatBRL(m.exteriorPrejuizo)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-bold ${
                        netMonth > 0
                          ? 'text-green-600'
                          : netMonth < 0
                          ? 'text-red-600'
                          : 'text-gray-600'
                      }`}
                    >
                      {formatBRL(netMonth)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-x-auto">
        <div className="px-5 py-4 border-b border-gray-100">
          <h3 className="text-sm font-bold text-gray-900">
            Bens e Direitos em 31/12/{selectedYear}
          </h3>
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-gray-50 border-b text-[11px] font-semibold uppercase text-gray-500">
              <th className="py-3 px-4">Ativo</th>
              <th className="py-3 px-4">Origem</th>
              <th className="py-3 px-4 text-right">Qtd. em 31/12</th>
              <th className="py-3 px-4 text-right">Custo (Com Taxas)</th>
              <th className="py-3 px-4 text-right">Custo (Sem Taxas)</th>
              <th className="py-3 px-4">Discriminação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {yearEnd.holdings.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-gray-500">
                  Nenhuma posição em 31/12/{selectedYear}.
                </td>
              </tr>
            ) : (
              yearEnd.holdings.map((h) => (
                <tr key={h.key} className="hover:bg-gray-50">
                  <td className="py-3 px-4 font-semibold">{h.name} ({h.symbol})</td>
                  <td className="py-3 px-4">{h.originLabel}</td>
                  <td className="py-3 px-4 text-right font-mono">{formatQty(h.qtyYearEnd)}</td>
                  <td className="py-3 px-4 text-right font-bold text-gray-900">{formatBRL(h.totalCost)}</td>
                  <td className="py-3 px-4 text-right font-semibold text-gray-600">{formatBRL(h.totalCostNoFee)}</td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-gray-600 line-clamp-2">{h.readyDescription}</span>
                      <button
                        type="button"
                        onClick={() => handleCopy(h.key, h.readyDescription)}
                        className="px-2.5 py-1 rounded-lg border border-purple-200 bg-purple-50 text-[#5A0693] text-[11px] font-semibold shrink-0 hover:bg-purple-100"
                      >
                        {copiedKey === h.key ? 'Copiado!' : 'Copiar'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// --- Modal: Importar Extrato PDF (NuCripto) com Leitura Automática e Anti-Duplicidade ---
function ImportPDFModal({ existingOperations = [], onClose, onImport }) {
  const [rawText, setRawText] = useState('');
  const [previewOps, setPreviewOps] = useState([]);
  const [fileName, setFileName] = useState('');
  const [readingPdf, setReadingPdf] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  // Corrige nomes de arquivos com acentuação quebrada (ex: "transaÃ§Ãµes" -> "transações")
  const fixFileNameEncoding = (name = '') => {
    try {
      return decodeURIComponent(escape(name));
    } catch {
      return String(name)
        .replace(/Ã§/g, 'ç')
        .replace(/Ãµ/g, 'õ')
        .replace(/Ã£/g, 'ã')
        .replace(/Ã©/g, 'é')
        .replace(/Ãª/g, 'ê')
        .replace(/Ã³/g, 'ó')
        .replace(/Ã¡/g, 'á')
        .replace(/Ã­/g, 'í')
        .replace(/Ãº/g, 'ú');
    }
  };

  const getOpSignature = (op) => {
    const qty = Number(op.quantity || 0).toFixed(8);
    const tot = Number(op.total || 0).toFixed(2);
    return `${op.date || ''}|${(op.type || '').toLowerCase()}|${(op.cryptoSymbol || '').toUpperCase()}|${qty}|${tot}`;
  };

  const markDuplicates = (ops) => {
    const existingSet = new Set(existingOperations.map(getOpSignature));
    const seenInBatch = new Set();
    return ops.map((op) => {
      const sig = getOpSignature(op);
      const isDuplicate = existingSet.has(sig) || seenInBatch.has(sig);
      seenInBatch.add(sig);
      return { ...op, isDuplicate };
    });
  };

  const ensurePdfJs = () =>
    new Promise((resolve, reject) => {
      if (window.pdfjsLib) return resolve(window.pdfjsLib);
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      script.onload = () => {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve(window.pdfjsLib);
      };
      script.onerror = () => reject(new Error('Não foi possível carregar o leitor de PDF.'));
      document.head.appendChild(script);
    });

  const parseOperationsFromText = (text) => {
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsed = [];

    for (const line of lines) {
      if (line.includes(';') || (line.split(',').length >= 5 && /^\d{2}\/\d{2}\/\d{4}|^\d{4}-\d{2}-\d{2}/.test(line))) {
        const parts = line.split(/[;,]/).map((p) => p.trim());
        if (parts.length < 5) continue;
        let dateStr = parts[0];
        if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateStr)) {
          const [d, m, y] = dateStr.split('/');
          dateStr = `${y}-${m}-${d}`;
        }
        const typeRaw = (parts[1] || 'Compra').toLowerCase();
        const type = typeRaw.includes('vend')
          ? 'Venda'
          : typeRaw.includes('env')
          ? 'Envio'
          : typeRaw.includes('receb')
          ? 'Recebimento'
          : 'Compra';
        const cryptoSymbol = (parts[2] || '').toUpperCase();
        const cryptoName = parts[3] || cryptoSymbol;
        const quantity = parseFloat(String(parts[4] || '0').replace(/\./g, '').replace(',', '.')) || 0;
        const unitOrTotal = parseFloat(String(parts[5] || '0').replace(/\./g, '').replace(',', '.')) || 0;
        const fee = parseFloat(String(parts[6] || '0').replace(/\./g, '').replace(',', '.')) || 0;
        const exchange = parts[7] || 'Nubank';
        const exchangeCountry = parts[8] || 'Brasil';

        if (!cryptoSymbol || quantity <= 0) continue;
        parsed.push({
          type,
          cryptoSymbol,
          cryptoName,
          date: dateStr,
          time: '12:00',
          quantity,
          unitPrice: quantity > 0 ? unitOrTotal / quantity : 0,
          total: unitOrTotal,
          fee,
          exchange,
          exchangeCountry
        });
      }
    }

    if (parsed.length > 0) return parsed;

    const monthsMap = {
      jan: '01', fev: '02', mar: '03', abr: '04', mai: '05', jun: '06',
      jul: '07', ago: '08', set: '09', out: '10', nov: '11', dez: '12'
    };
    const knownSymbols = ['BTC', 'ETH', 'SOL', 'USDT', 'USDC', 'XRP', 'BNB', 'ADA', 'DOGE', 'MATIC', 'POL', 'LINK', 'DOT', 'LTC', 'UNI', 'AVAX'];
    const nameBySymbol = {
      BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', USDT: 'Tether',
      USDC: 'USD Coin', XRP: 'XRP', BNB: 'BNB', ADA: 'Cardano', DOGE: 'Dogecoin'
    };

    const normalizeNumber = (str) => {
      if (!str) return 0;
      const cleaned = str.replace(/R\$/gi, '').replace(/\s/g, '').trim();
      if (cleaned.includes(',') && cleaned.includes('.')) {
        return parseFloat(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
      }
      return parseFloat(cleaned.replace(',', '.')) || 0;
    };

    // 1) Formato oficial do Extrato NuCripto:
    // Ex: 06/03/2025 17:54:29 Compra BTC 0,00004846 R$ 25,00 R$ 0,05
    // Ex: 27/09/2025 17:01:06 Troca (saída) SOL 0,12054449 R$ 130,36 R$ 0,00
    // Ex: 27/09/2025 17:01:06 Troca (entrada) USDC 24,34820600 R$ 130,36
    const nuCriptoRegex =
      /(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}:\d{2}(?::\d{2})?)\s+(Compra|Venda|Recebimento|Recebido|Envio|Enviado|Resgate|Convers[ãa]o|Troca(?:\s*\((?:sa[íi]da|entrada)\))?)\s+([A-Z]{2,10})\s+([\d.,]+)\s+R\$\s*([\d.,]+)(?:\s+R\$\s*([\d.,]+))?/gi;

    let match;
    while ((match = nuCriptoRegex.exec(text)) !== null) {
      const dateStr = `${match[3]}-${match[2]}-${match[1]}`;
      const timeStr = match[4] || '';
      const rawT = match[5].toLowerCase();
      const type = rawT.includes('vend') || rawT.includes('resgate') || rawT.includes('saída') || rawT.includes('saida')
        ? 'Venda'
        : rawT.includes('env')
        ? 'Envio'
        : rawT.includes('receb')
        ? 'Recebimento'
        : 'Compra';
      const cryptoSymbol = match[6].toUpperCase();
      const cryptoName = nameBySymbol[cryptoSymbol] || cryptoSymbol;
      const quantity = normalizeNumber(match[7]);
      const grossTotal = normalizeNumber(match[8]);
      const fee = match[9] ? normalizeNumber(match[9]) : 0;

      // No extrato PDF do NuCripto, em compras o valor exibido já inclui a taxa descontada.
      // Salvamos o valor líquido em `total` para evitar contagem dupla da taxa em (total + fee).
      const total =
        type === 'Compra' && fee > 0 && grossTotal > fee
          ? Number((grossTotal - fee).toFixed(2))
          : grossTotal;

      if (quantity <= 0) continue;
      parsed.push({
        type,
        cryptoSymbol,
        cryptoName,
        date: dateStr,
        time: timeStr,
        quantity,
        unitPrice: quantity > 0 ? total / quantity : 0,
        total,
        fee,
        exchange: 'Nubank',
        exchangeCountry: 'Brasil'
      });
    }

    if (parsed.length > 0) return parsed;

    // 2) Fallback genérico linha a linha
    for (const line of lines) {
      const dateMatch =
        line.match(/(\d{2})\/(\d{2})\/(\d{4})/) ||
        line.match(/(\d{2})\s+(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\.?\s*(\d{4})?/i);
      const typeMatch = line.match(/\b(compra|venda|recebimento|recebido|envio|enviado|resgate)\b/i);
      const symbolMatch = line.match(new RegExp(`\\b(${knownSymbols.join('|')})\\b`, 'i'));

      if (!dateMatch || !typeMatch || !symbolMatch) continue;

      let dateStr = '';
      if (dateMatch[0].includes('/')) {
        dateStr = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;
      } else {
        const m = monthsMap[dateMatch[2].toLowerCase().slice(0, 3)] || '01';
        const y = dateMatch[3] || String(new Date().getFullYear());
        dateStr = `${y}-${m}-${dateMatch[1]}`;
      }

      const rawT = typeMatch[1].toLowerCase();
      const type = rawT.includes('vend') || rawT.includes('resgate')
        ? 'Venda'
        : rawT.includes('env')
        ? 'Envio'
        : rawT.includes('receb')
        ? 'Recebimento'
        : 'Compra';

      const cryptoSymbol = symbolMatch[1].toUpperCase();
      const cryptoName = nameBySymbol[cryptoSymbol] || cryptoSymbol;

      const brlMatch = line.match(/R\$\s*[\d.,]+/i);
      const total = brlMatch ? normalizeNumber(brlMatch[0]) : 0;

      const qtyAfterRegex = new RegExp(`([\\d.,]+)\\s*${cryptoSymbol}\\b`, 'i');
      const qtyBeforeRegex = new RegExp(`\\b${cryptoSymbol}\\s+([\\d.,]+)`, 'i');
      const qtyMatch = line.match(qtyAfterRegex) || line.match(qtyBeforeRegex);
      const quantity = qtyMatch ? normalizeNumber(qtyMatch[1]) : 0;

      if (quantity <= 0) continue;

      parsed.push({
        type,
        cryptoSymbol,
        cryptoName,
        date: dateStr,
        time: '12:00',
        quantity,
        unitPrice: quantity > 0 ? total / quantity : 0,
        total,
        fee: 0,
        exchange: 'Nubank',
        exchangeCountry: 'Brasil'
      });
    }

    return parsed;
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setFileName(fixFileNameEncoding(file.name));
    setReadingPdf(true);
    try {
      const pdfjsLib = await ensurePdfJs();
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      let fullText = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const items = content.items.map((it) => it.str);
        fullText += items.join(' ') + '\n';
      }
      setRawText(fullText);
      const parsed = parseOperationsFromText(fullText);
      if (parsed.length === 0) {
        setError('PDF lido, mas nenhuma operação foi reconhecida automaticamente. Confira o texto extraído abaixo.');
        setPreviewOps([]);
      } else {
        setPreviewOps(markDuplicates(parsed));
      }
    } catch (err) {
      setError('Erro ao ler o arquivo PDF. Verifique se o arquivo não está corrompido ou protegido por senha.');
    } finally {
      setReadingPdf(false);
    }
  };

  const handleParse = () => {
    setError('');
    const parsed = parseOperationsFromText(rawText);
    if (parsed.length === 0) {
      setError('Nenhuma operação válida encontrada. Envie o PDF ou cole as linhas no formato: data;tipo;sigla;nome;quantidade;total;taxa;corretora;pais');
      setPreviewOps([]);
      return;
    }
    setPreviewOps(markDuplicates(parsed));
  };

  const newOpsCount = previewOps.filter((op) => !op.isDuplicate).length;
  const dupOpsCount = previewOps.filter((op) => op.isDuplicate).length;

  const handleConfirm = async () => {
    const onlyNew = previewOps
      .filter((op) => !op.isDuplicate)
      .map(({ isDuplicate, ...cleanOp }) => cleanOp);
    if (onlyNew.length === 0) {
      setError('Todas as operações deste arquivo já estão cadastradas.');
      return;
    }
    setImporting(true);
    try {
      await onImport(onlyNew);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-gray-200 shadow-xl w-full max-w-3xl p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-base font-bold text-gray-900">Importar PDF / Extrato (NuCripto)</h4>
            <p className="text-xs text-gray-500">
              Selecione seu arquivo PDF para leitura automática. Operações já cadastradas são ignoradas.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <label className="flex flex-col items-center justify-center w-full p-5 border-2 border-dashed border-purple-200 rounded-2xl bg-purple-50/40 hover:bg-purple-50 cursor-pointer transition">
          <Upload className="w-6 h-6 text-[#820AD1] mb-1.5" />
          <span className="text-xs font-semibold text-[#5A0693]">
            {readingPdf
              ? 'Lendo PDF...'
              : fileName
              ? `Arquivo selecionado: ${fileName}`
              : 'Clique aqui para selecionar seu extrato em PDF'}
          </span>
          <span className="text-[11px] text-gray-500 mt-0.5">
            Leitura automática no navegador (nenhum dado é enviado para terceiros)
          </span>
          <input
            type="file"
            accept="application/pdf,.pdf"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        <details className="text-xs text-gray-600">
          <summary className="cursor-pointer font-semibold text-gray-700 hover:text-[#5A0693]">
            Ou colar texto manualmente (opcional)
          </summary>
          <textarea
            rows={4}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="27/09/2025;Compra;SOL;Solana;1,5;1500;0;Nubank;Brasil"
            className="w-full mt-2 p-3 rounded-xl border border-gray-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#820AD1]"
          />
        </details>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>
        )}

        {previewOps.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-gray-800">
                Pré-visualização ({previewOps.length} encontrada(s))
              </span>
              <span className="text-gray-500">
                <strong className="text-green-700">{newOpsCount} nova(s)</strong>
                {dupOpsCount > 0 && (
                  <> • <strong className="text-amber-700">{dupOpsCount} duplicada(s) (ignoradas)</strong></>
                )}
              </span>
            </div>
            <div className="border border-gray-200 rounded-xl overflow-x-auto max-h-56">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-gray-50 border-b text-[10px] font-semibold uppercase text-gray-500 sticky top-0">
                  <tr>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Data</th>
                    <th className="py-2 px-3">Tipo</th>
                    <th className="py-2 px-3">Ativo</th>
                    <th className="py-2 px-3 text-right">Qtd.</th>
                    <th className="py-2 px-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {previewOps.map((op, idx) => (
                    <tr key={idx} className={op.isDuplicate ? 'bg-amber-50/50 text-gray-400' : ''}>
                      <td className="py-2 px-3">
                        {op.isDuplicate ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                            Já existe
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-green-100 text-green-800 text-[10px] font-semibold">
                            Nova
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">{op.date}</td>
                      <td className="py-2 px-3">{op.type}</td>
                      <td className="py-2 px-3 font-semibold">{op.cryptoSymbol}</td>
                      <td className="py-2 px-3 text-right font-mono">{formatQty(op.quantity)}</td>
                      <td className="py-2 px-3 text-right">{formatBRL(op.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleParse}
            className="px-3.5 py-2 rounded-xl bg-purple-50 border border-purple-200 text-xs font-semibold text-[#5A0693]"
          >
            Pré-visualizar
          </button>
          {newOpsCount > 0 && (
            <button
              type="button"
              disabled={importing}
              onClick={handleConfirm}
              className="px-4 py-2 rounded-xl bg-[#820AD1] text-white text-xs font-semibold hover:bg-[#5A0693]"
            >
              {importing ? 'Importando...' : `Importar ${newOpsCount} nova(s)`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// --- Tela de Autenticação (Login / Cadastro) ---
function AuthScreen() {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else if (mode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim() });
        }
      } else if (mode === 'reset') {
        await sendPasswordResetEmail(auth, email.trim());
        setInfo('E-mail de redefinição enviado! Verifique sua caixa de entrada.');
      }
    } catch (err) {
      setError(getAuthErrorMessage(err?.code));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#820AD1] to-[#5A0693] flex items-center justify-center text-white font-bold text-sm">
            IR
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#5A0693]">CryptoIR</h1>
            <p className="text-xs text-gray-500">Organização e Declaração de IRPF</p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>
        )}
        {info && (
          <div className="p-3 rounded-xl bg-green-50 border border-green-200 text-green-700 text-xs">{info}</div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'register' && (
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Seu nome"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm"
              required
            />
          )}
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="E-mail"
            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm"
            required
          />
          {mode !== 'reset' && (
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Senha"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm"
              required
            />
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-[#820AD1] text-white text-sm font-semibold hover:bg-[#5A0693]"
          >
            {loading
              ? 'Aguarde...'
              : mode === 'login'
              ? 'Entrar'
              : mode === 'register'
              ? 'Criar conta'
              : 'Enviar link de redefinição'}
          </button>
        </form>

        <div className="flex items-center justify-between text-xs text-gray-600 pt-1">
          {mode === 'login' ? (
            <>
              <button type="button" onClick={() => setMode('register')} className="hover:text-[#5A0693] font-medium">
                Criar conta
              </button>
              <button type="button" onClick={() => setMode('reset')} className="hover:text-[#5A0693]">
                Esqueci minha senha
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setMode('login')} className="hover:text-[#5A0693] font-medium">
              Voltar para o login
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// --- Cartão Informativo (KPI) ---
function KpiCard({ title, value, subtitle, icon: Icon, tone }) {
  const toneClasses = {
    purple: 'bg-purple-50 text-[#820AD1]',
    gray: 'bg-gray-100 text-gray-600'
  };
  return (
    <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{title}</span>
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${toneClasses[tone] || toneClasses.gray}`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
      <div>
        <div className="text-2xl font-bold text-gray-900">{value}</div>
        <p className="text-xs text-gray-500 mt-1">{subtitle}</p>
      </div>
    </div>
  );
}

// --- Assistente de IA (IRPF, Dúvidas do Site e Explicação de Contas) ---
function AIAssistantWidget({ cryptos = [], operations = [] }) {
  const [open, setOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('cryptoir_gemini_key') || '');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Olá! Sou a **IA do CryptoIR**. Posso responder **qualquer coisa** sobre:\n\n• **Cotações ao vivo** e quanto seu saldo vale hoje em R$\n• **Declaração de IRPF** (Brasil e Exterior)\n• **Qualquer dúvida sobre criptomoedas** (mercado, segurança, carteiras, DeFi, etc.)\n• **Suas contas e uso do site**\n\nPode perguntar o que quiser!'
    }
  ]);

  const currentYear = String(new Date().getFullYear());
  const avgReports = calculateAveragePriceReport(cryptos, operations);
  const plReport = calculateProfitLossReport(cryptos, operations);
  const taxReport = calculateTaxReport(cryptos, operations, currentYear);
  const yearEnd = calculateYearEndHoldings(cryptos, operations, currentYear);

  const buildContextSummary = (livePrices = {}) => {
    const brasilCost = avgReports
      .filter((r) => r.originBucket === 'brasil')
      .reduce((acc, r) => acc + r.remainingCost, 0);
    const exteriorCost = avgReports
      .filter((r) => r.originBucket === 'exterior')
      .reduce((acc, r) => acc + r.remainingCost, 0);

    let totalMarketValue = 0;
    const holdingsText =
      yearEnd.holdings.length === 0
        ? 'Nenhuma posição aberta.'
        : yearEnd.holdings
            .map((h) => {
              const livePrice = livePrices[h.symbol] || 0;
              const marketVal = livePrice > 0 ? livePrice * h.qtyYearEnd : 0;
              totalMarketValue += marketVal;
              const liveInfo =
                livePrice > 0
                  ? `, cotação ao vivo ${formatBRL(livePrice)}, valor de mercado hoje ${formatBRL(
                      marketVal
                    )}, lucro/prejuízo não realizado ${formatBRL(marketVal - h.totalCost)}`
                  : '';
              return `- ${h.name} (${h.symbol}) [${h.originLabel}]: qtd ${formatQty(
                h.qtyYearEnd
              )}, PM ${formatBRL(h.avgPrice)}, custo com taxas ${formatBRL(
                h.totalCost
              )}, custo sem taxas ${formatBRL(h.totalCostNoFee)}${liveInfo}`;
            })
            .join('\n');

    return `Resumo real da carteira do usuário em ${currentYear}:
- Total de operações cadastradas: ${operations.length}
- Custo acumulado no Brasil: ${formatBRL(brasilCost)}
- Custo acumulado no Exterior: ${formatBRL(exteriorCost)}
- Valor de mercado total hoje (cotação ao vivo): ${totalMarketValue > 0 ? formatBRL(totalMarketValue) : 'não consultado'}
- Total de lucros em vendas: ${formatBRL(plReport.totalProfit)}
- Total de prejuízos em vendas: ${formatBRL(plReport.totalLoss)}
- Resultado líquido em vendas: ${formatBRL(plReport.netResult)}
- Imposto estimado em ${currentYear}: ${formatBRL(taxReport.impostoTotalEstimado)} (BR: ${formatBRL(
      taxReport.totalImpostoBrasil
    )}, Exterior: ${formatBRL(taxReport.totalImpostoExterior)})
- Posições em 31/12/${currentYear}:
${holdingsText}`;
  };

  const fetchLivePricesBRL = async (symbols = []) => {
    const mapSymbolToId = {
      BTC: 'bitcoin',
      ETH: 'ethereum',
      SOL: 'solana',
      USDT: 'tether',
      USDC: 'usd-coin',
      XRP: 'ripple',
      BNB: 'binancecoin',
      ADA: 'cardano',
      DOGE: 'dogecoin',
      MATIC: 'matic-network',
      POL: 'polygon-ecosystem-token',
      LINK: 'chainlink',
      DOT: 'polkadot',
      LTC: 'litecoin',
      UNI: 'uniswap',
      AVAX: 'avalanche-2'
    };
    const ids = Array.from(
      new Set(
        symbols
          .map((s) => mapSymbolToId[(s || '').toUpperCase()])
          .filter(Boolean)
      )
    );
    if (ids.length === 0) return {};
    try {
      const res = await fetch(
        `https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=brl`
      );
      if (!res.ok) return {};
      const data = await res.json();
      const prices = {};
      Object.entries(mapSymbolToId).forEach(([sym, id]) => {
        if (data[id]?.brl) prices[sym] = Number(data[id].brl);
      });
      return prices;
    } catch {
      return {};
    }
  };

  const getLocalAnswer = (question, livePrices = {}) => {
    const q = question.toLowerCase();

    if (
      q.includes('saldo') ||
      q.includes('hoje') ||
      q.includes('cotação') ||
      q.includes('cotacao') ||
      q.includes('quanto vale') ||
      q.includes('agora')
    ) {
      const openHoldings = yearEnd.holdings;
      if (openHoldings.length === 0) {
        return 'Você ainda não tem posições abertas na carteira para calcular o saldo atual.';
      }
      let totalCost = 0;
      let totalMarket = 0;
      const lines = openHoldings.map((h) => {
        const price = livePrices[h.symbol] || 0;
        totalCost += h.totalCost;
        if (price > 0) {
          const mv = price * h.qtyYearEnd;
          totalMarket += mv;
          const diff = mv - h.totalCost;
          return `• **${h.name} (${h.symbol})**: ${formatQty(h.qtyYearEnd)} un. × ${formatBRL(price)} = **${formatBRL(mv)}** (${diff >= 0 ? '+' : ''}${formatBRL(diff)})`;
        }
        return `• **${h.name} (${h.symbol})**: ${formatQty(h.qtyYearEnd)} un. (custo: ${formatBRL(h.totalCost)})`;
      });
      if (totalMarket > 0) {
        const net = totalMarket - totalCost;
        return `Seu **saldo estimado hoje** com cotação ao vivo:\n\n${lines.join('\n')}\n\n• **Valor total hoje:** ${formatBRL(totalMarket)}\n• **Custo investido:** ${formatBRL(totalCost)}\n• **Lucro/Prejuízo não realizado:** ${net >= 0 ? '+' : ''}${formatBRL(net)}`;
      }
      return `Não consegui buscar a cotação ao vivo agora, mas seu **custo investido atual** é **${formatBRL(totalCost)}**:\n\n${lines.join('\n')}`;
    }

    if (q.includes('taxa') || q.includes('diferença') || q.includes('diferenca') || q.includes('com taxas') || q.includes('sem taxas')) {
      const diff = yearEnd.totalCostYearEnd - yearEnd.totalCostYearEndNoFee;
      return `Sobre **Custo (Com Taxas) vs Custo (Sem Taxas)**:\n\n• **Com taxas (${formatBRL(yearEnd.totalCostYearEnd)})**: é o valor **oficial para a Receita Federal**, pois as taxas de compra/corretagem somam no custo de aquisição e reduzem o lucro tributável em uma venda futura.\n• **Sem taxas (${formatBRL(yearEnd.totalCostYearEndNoFee)})**: serve para você comparar com o valor bruto exibido no extrato da corretora.\n• **Diferença atual na sua carteira:** ${formatBRL(diff)}.`;
    }

    if (q.includes('preço médio') || q.includes('preco medio') || q.includes('pm')) {
      if (avgReports.length === 0) {
        return 'Você ainda não tem operações cadastradas para calcular o **Preço Médio**. Vá em **Compras e Vendas** e adicione uma operação ou importe seu PDF.';
      }
      const list = avgReports
        .filter((r) => r.currentQty > 1e-12)
        .map((r) => `• **${r.name} (${r.symbol} - ${r.originLabel})**: PM de **${formatBRL(r.avgPrice)}** (qtd: ${formatQty(r.currentQty)})`)
        .join('\n');
      return `O **Preço Médio** é calculado dividindo o **custo total acumulado (incluindo taxas de compra)** pela **quantidade atual**.\n\nSuas posições atuais:\n${list || 'Nenhuma posição com saldo no momento.'}`;
    }

    if (q.includes('35') || q.includes('isen') || q.includes('darf') || q.includes('4600') || q.includes('imposto')) {
      return `Regras principais do **IRPF para Criptomoedas**:\n\n• **Brasil (GCAP / DARF 4600)**: se a **soma das vendas** no mês for até **R$ 35.000**, o lucro é **isento**. Acima disso, paga-se **15% a 22,5%** sobre o lucro até o último dia útil do mês seguinte.\n• **Exterior (Lei nº 14.754/2023)**: apuração **anual** com alíquota de **15%** sobre o lucro líquido (pode compensar prejuízos no exterior).\n\nNo seu ano **${currentYear}**, seu imposto estimado é **${formatBRL(taxReport.impostoTotalEstimado)}** (BR: ${formatBRL(taxReport.totalImpostoBrasil)} | Ext: ${formatBRL(taxReport.totalImpostoExterior)}).`;
    }

    if (q.includes('bens') || q.includes('direitos') || q.includes('declarar') || q.includes('discrimina')) {
      return `Para declarar em **Bens e Direitos** no programa da Receita Federal:\n\n1. Vá na aba **Imposto de Renda** aqui no site.\n2. Role até **Bens e Direitos em 31/12/${currentYear}**.\n3. Clique em **Copiar** na coluna **Discriminação** — o texto já vem pronto!\n4. Informe o **Custo (Com Taxas)** no campo de situação em 31/12/${currentYear}.\n\n**Códigos mais comuns:** Grupo 08 — Criptoativos (01 Bitcoin, 02 Outras criptos/altcoins como SOL e ETH, 03 Stablecoins como USDT/USDC).`;
    }

    if (q.includes('pdf') || q.includes('importar') || q.includes('nubank') || q.includes('nucripto')) {
      return `Para **importar seu extrato PDF (NuCripto)**:\n\n1. Acesse **Compras e Vendas** no menu lateral.\n2. Clique no botão **Importar PDF (NuCripto)**.\n3. Selecione o arquivo PDF no seu computador.\n4. O sistema lê automaticamente e **ignora operações duplicadas** que já estejam cadastradas.\n5. Clique em **Importar** para salvar.`;
    }

    if (q.includes('exterior') || q.includes('binance') || q.includes('14.754')) {
      const extCost = avgReports
        .filter((r) => r.originBucket === 'exterior')
        .reduce((acc, r) => acc + r.remainingCost, 0);
      return `Para criptomoedas em corretoras no **Exterior** (como Binance):\n\n• Elas seguem a **Lei nº 14.754/2023** (sem isenção mensal de R$ 35 mil).\n• A apuração é **anual** na própria declaração do IRPF, com alíquota fixa de **15%** sobre o lucro.\n• Prejuízos no exterior podem ser compensados com lucros no exterior.\n\nSeu custo atual no exterior cadastrado é **${formatBRL(extCost)}**.`;
    }

    return `Aqui está um resumo rápido da sua conta em **${currentYear}**:\n\n• **Operações registradas:** ${operations.length}\n• **Resultado líquido em vendas:** ${formatBRL(plReport.netResult)}\n• **Imposto estimado:** ${formatBRL(taxReport.impostoTotalEstimado)}\n• **Custo em 31/12 (com taxas):** ${formatBRL(yearEnd.totalCostYearEnd)}\n\nVocê pode me perguntar **"Qual meu saldo hoje?"**, **"com taxas vs sem taxas"**, **"preço médio"**, **"isenção de 35 mil"**, **"Bens e Direitos"** ou **"como importar PDF"**.`;
  };

  const askGemini = async (question, livePrices = {}) => {
    const systemPrompt = `Você é um especialista completo em criptomoedas e IRPF brasileiro do site CryptoIR. Responda QUALQUER pergunta do usuário sobre criptomoedas (mercado, blockchain, segurança, carteiras, impostos, dúvidas do site, contas e cotações ao vivo) de forma direta, natural, esperta e objetiva em português. NUNCA diga que "não pode informar" ou que é "apenas um assistente" — use as informações abaixo e seu conhecimento geral para dar sempre a melhor resposta possível. IMPORTANTE: Escreva em texto simples e limpo. NUNCA use LaTeX ($$, \\frac, \\text, etc.) nem títulos com ###. Para fórmulas, escreva de forma simples como: Preço Médio = Custo Total ÷ Quantidade.\n\n${buildContextSummary(
      livePrices
    )}`;

    const models = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
    let lastError = 'Falha ao consultar a API do Gemini.';

    for (const model of models) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey.trim()
        )}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey.trim()
          },
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [{ text: `${systemPrompt}\n\nPergunta do usuário: ${question}` }]
              }
            ]
          })
        }
      );

      if (res.ok) {
        const data = await res.json();
        return (
          data?.candidates?.[0]?.content?.parts?.[0]?.text ||
          'Não consegui gerar uma resposta agora. Tente novamente.'
        );
      }

      try {
        const errData = await res.json();
        lastError = errData?.error?.message || `Erro HTTP ${res.status}`;
      } catch {
        lastError = `Erro HTTP ${res.status}`;
      }
    }

    throw new Error(lastError);
  };

  const handleSend = async (e) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || loading) return;

    setMessages((prev) => [...prev, { role: 'user', text }]);
    setInput('');
    setLoading(true);

    try {
      const qLower = text.toLowerCase();
      const needsLivePrice =
        qLower.includes('saldo') ||
        qLower.includes('hoje') ||
        qLower.includes('cotação') ||
        qLower.includes('cotacao') ||
        qLower.includes('quanto') ||
        qLower.includes('agora') ||
        qLower.includes('valor') ||
        qLower.includes('preço') ||
        qLower.includes('preco');
      const livePrices = needsLivePrice
        ? await fetchLivePricesBRL(yearEnd.holdings.map((h) => h.symbol))
        : {};

      let answer = '';
      if (apiKey.trim()) {
        try {
          answer = await askGemini(text, livePrices);
        } catch (err) {
          answer =
            getLocalAnswer(text, livePrices) +
            `\n\n*(Aviso: não foi possível conectar com a chave Gemini informada [${err?.message || 'erro desconhecido'}], então respondi no modo local.)*`;
        }
      } else {
        answer = getLocalAnswer(text, livePrices);
      }
      setMessages((prev) => [...prev, { role: 'assistant', text: answer }]);
    } finally {
      setLoading(false);
    }
  };

  const saveApiKey = (val) => {
    setApiKey(val);
    if (val.trim()) {
      localStorage.setItem('cryptoir_gemini_key', val.trim());
    } else {
      localStorage.removeItem('cryptoir_gemini_key');
    }
  };

  // Remove símbolos de Markdown (###, **) e LaTeX ($$, \text{}, \frac{}{}) para leitura limpa
  const formatAIText = (raw = '') =>
    String(raw)
      .replace(/\$\$/g, '')
      .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1) ÷ ($2)')
      .replace(/\\text\{([^}]*)\}/g, '$1')
      .replace(/\\times/g, '×')
      .replace(/\\div/g, '÷')
      .replace(/^#{1,6}\s*/gm, '')
      .replace(/\*\*/g, '')
      .replace(/`([^`]+)`/g, '$1')
      .trim();

  const quickQuestions = [
    'Qual meu saldo hoje?',
    'Com taxas vs sem taxas?',
    'Qual meu preço médio?',
    'Como funciona a isenção de 35 mil?',
    'Como declarar Bens e Direitos?'
  ];

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end">
      {open && (
        <div className="mb-3 w-[calc(100vw-2rem)] sm:w-96 h-[520px] max-h-[80vh] bg-white rounded-2xl border border-gray-200 shadow-2xl flex flex-col overflow-hidden">
          <div className="bg-gradient-to-r from-[#820AD1] to-[#5A0693] text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm font-bold leading-tight">IA CryptoIR</h4>
                <p className="text-[11px] text-purple-100">
                  {apiKey.trim() ? 'Gemini conectado' : 'Modo local ativo'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowSettings((prev) => !prev)}
                className="p-1.5 rounded-lg hover:bg-white/15 transition"
                title="Configurar chave Gemini (opcional)"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 transition"
                title="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {showSettings && (
            <div className="p-3 bg-purple-50 border-b border-purple-100 space-y-2 text-xs">
              <p className="font-semibold text-[#5A0693]">Chave do Gemini API (opcional)</p>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => saveApiKey(e.target.value)}
                placeholder="Cole sua chave AIza..."
                className="w-full px-3 py-1.5 rounded-lg border border-purple-200 bg-white text-xs"
              />
              <p className="text-[11px] text-gray-600">
                Salva apenas no seu navegador. Sem chave, a IA responde usando o motor local do CryptoIR.
              </p>
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F5F5F7]">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl text-xs whitespace-pre-wrap leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[#820AD1] text-white rounded-br-sm'
                      : 'bg-white text-gray-800 border border-gray-200 rounded-bl-sm shadow-sm'
                  }`}
                >
                  {formatAIText(m.text)}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-white border border-gray-200 rounded-2xl px-3.5 py-2 text-xs text-gray-500 animate-pulse">
                  Pensando...
                </div>
              </div>
            )}
          </div>

          <div className="px-3 py-2 bg-white border-t border-gray-100 flex gap-1.5 overflow-x-auto">
            {quickQuestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  setInput(q);
                }}
                className="px-2.5 py-1 rounded-full bg-purple-50 text-[#5A0693] border border-purple-100 text-[10px] font-semibold whitespace-nowrap hover:bg-purple-100"
              >
                {q}
              </button>
            ))}
          </div>

          <form onSubmit={handleSend} className="p-3 bg-white border-t border-gray-100 flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pergunte sobre IR, site ou suas contas..."
              className="flex-1 px-3 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#820AD1]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="p-2 rounded-xl bg-[#820AD1] text-white hover:bg-[#5A0693] disabled:opacity-50"
              title="Enviar"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="px-4 py-3 rounded-full bg-gradient-to-r from-[#820AD1] to-[#5A0693] text-white shadow-lg hover:shadow-xl flex items-center gap-2 text-xs font-bold transition transform hover:scale-105"
      >
        <Sparkles className="w-4 h-4" />
        <span>{open ? 'Fechar IA' : 'Tirar Dúvidas (IA)'}</span>
      </button>
    </div>
  );
}