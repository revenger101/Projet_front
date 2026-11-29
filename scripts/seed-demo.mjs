// Demo account: creates it if needed and (re)fills it with ~4 months of sample data.
//
//   npm run seed:demo           -> Firebase Emulator Suite (npm run emulators must be running)
//   npm run seed:demo -- --prod -> the real project of src/environments/environment.ts
//
// Running it again resets the demo: every document of the demo user is deleted, then rewritten.
// Data is generated from today's date with a fixed seed, so the demo always looks "current".
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import {
  Timestamp,
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';

const DEMO = { email: 'demo@example.com', password: 'Demo2026!', displayName: 'Compte démo' };

const prod = process.argv.includes('--prod');
const EMULATOR_AUTH = 'http://127.0.0.1:9099';

// ---------- Firebase connection ----------

/** Reads the firebase block of src/environments/environment.ts (single source of the config). */
function prodConfig() {
  const source = readFileSync(new URL('../src/environments/environment.ts', import.meta.url), 'utf8');
  const block = source.match(/firebase:\s*\{([^}]*)\}/)?.[1] ?? '';
  return Object.fromEntries([...block.matchAll(/(\w+):\s*'([^']*)'/g)].map((m) => [m[1], m[2]]));
}

const config = prod
  ? prodConfig()
  : { apiKey: 'demo-api-key', authDomain: 'demo-expense-tracker.firebaseapp.com', projectId: 'demo-expense-tracker' };
const app = initializeApp(config);
const auth = getAuth(app);
const db = getFirestore(app);
if (!prod) {
  connectAuthEmulator(auth, EMULATOR_AUTH, { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

/**
 * The app only opens to verified emails, and nobody can read the demo mailbox:
 * the account is created already verified.
 * - Emulator: normal sign-up, then the emulator's admin API sets emailVerified.
 * - Production: `firebase auth:import` (uses your `firebase login`) with a SHA-256 password hash.
 */
async function signInDemo() {
  try {
    return (await signInWithEmailAndPassword(auth, DEMO.email, DEMO.password)).user;
  } catch (error) {
    if (!['auth/invalid-credential', 'auth/user-not-found'].includes(error.code)) throw error;
  }
  console.log('Création du compte de démonstration…');
  if (prod) {
    importProdAccount();
  } else {
    const { user } = await createUserWithEmailAndPassword(auth, DEMO.email, DEMO.password);
    const response = await fetch(
      `${EMULATOR_AUTH}/identitytoolkit.googleapis.com/v1/projects/${config.projectId}/accounts:update`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
        body: JSON.stringify({ localId: user.uid, emailVerified: true, displayName: DEMO.displayName }),
      },
    );
    if (!response.ok) throw new Error(`Emulator accounts:update failed: ${response.status}`);
  }
  // Signing in again gives a token whose email_verified claim is true.
  return (await signInWithEmailAndPassword(auth, DEMO.email, DEMO.password)).user;
}

function importProdAccount() {
  const salt = randomBytes(16);
  const hash = createHash('sha256').update(Buffer.concat([salt, Buffer.from(DEMO.password)])).digest();
  const file = join(tmpdir(), `demo-account-${Date.now()}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      users: [
        {
          localId: 'demo-account',
          email: DEMO.email,
          emailVerified: true,
          displayName: DEMO.displayName,
          passwordHash: hash.toString('base64'),
          salt: salt.toString('base64'),
        },
      ],
    }),
  );
  try {
    const command =
      `npx firebase auth:import "${file}" --project ${config.projectId} ` +
      '--hash-algo=SHA256 --rounds=1 --hash-input-order=SALT_FIRST';
    const result = spawnSync(command, { stdio: 'inherit', shell: true });
    if (result.status !== 0) throw new Error('firebase auth:import failed (run `npx firebase login` first).');
  } finally {
    rmSync(file, { force: true });
  }
}

// ---------- Sample data ----------

/** Small seeded PRNG: same data every run (for a given day). */
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = random(20261129);
const between = (min, max) => min + rand() * (max - min);
const pick = (list) => list[Math.floor(rand() * list.length)];
/** TND amount -> millimes, rounded to 100 millimes like real receipts. */
const tnd = (value) => Math.round(value * 10) * 100;

const CATEGORIES = {
  food: { name: 'Alimentation', color: '#ef6c00', icon: 'restaurant', isDefault: true },
  transport: { name: 'Transport', color: '#1e88e5', icon: 'directions_car', isDefault: true },
  housing: { name: 'Logement', color: '#6d4c41', icon: 'home', isDefault: true },
  bills: { name: 'Factures', color: '#8e24aa', icon: 'receipt_long', isDefault: true },
  health: { name: 'Santé', color: '#e53935', icon: 'medical_services', isDefault: true },
  leisure: { name: 'Loisirs', color: '#43a047', icon: 'sports_esports', isDefault: true },
  shopping: { name: 'Shopping', color: '#d81b60', icon: 'shopping_bag', isDefault: true },
  education: { name: 'Éducation', color: '#3949ab', icon: 'school', isDefault: true },
  other: { name: 'Autres', color: '#757575', icon: 'category', isDefault: true },
};

const today = new Date();
today.setHours(0, 0, 0, 0);
const day = (year, month, d) => new Date(year, month, d);
const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
const monthId = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

function buildTransactions() {
  const list = [];
  const add = (date, amount, categoryId, description, tags = [], source = 'manual') => {
    if (date <= today) list.push({ date, amount, categoryId, description, tags, source });
  };
  for (let back = 3; back >= 0; back--) {
    const y = today.getFullYear();
    const m = today.getMonth() - back;
    add(day(y, m, 1), tnd(650), 'housing', 'Loyer', ['logement'], 'planned');
    add(day(y, m, 3), tnd(60), 'leisure', 'Salle de sport', ['abonnement'], 'planned');
    add(day(y, m, 5), tnd(45), 'bills', 'Internet', ['abonnement'], 'planned');
    add(day(y, m, 12), tnd(between(55, 95)), 'bills', 'Électricité et gaz', ['facture']);
    for (const d of [2, 9, 16, 23]) {
      add(day(y, m, d + Math.floor(between(0, 3))), tnd(between(60, 140)), 'food', 'Courses', ['courses']);
    }
    for (let i = 0; i < 6; i++) {
      add(day(y, m, Math.ceil(between(1, 28))), tnd(between(8, 35)), 'food',
        pick(['Café', 'Restaurant', 'Boulangerie', 'Pizzeria']), ['sortie']);
    }
    for (let i = 0; i < 7; i++) {
      add(day(y, m, Math.ceil(between(1, 28))), tnd(between(5, 22)), 'transport',
        pick(['Taxi', 'Métro', 'Louage', 'Bus']));
    }
    add(day(y, m, 8), tnd(between(65, 80)), 'transport', 'Carburant', ['voiture']);
    add(day(y, m, 22), tnd(between(65, 80)), 'transport', 'Carburant', ['voiture']);
    add(day(y, m, Math.ceil(between(1, 28))), tnd(between(18, 50)), 'health', 'Pharmacie');
    add(day(y, m, Math.ceil(between(1, 28))), tnd(between(14, 30)), 'leisure', pick(['Cinéma', 'Concert', 'Musée']), ['sortie']);
    add(day(y, m, Math.ceil(between(1, 28))), tnd(between(60, 180)), 'shopping', pick(['Vêtements', 'Chaussures', 'Électronique']));
    add(day(y, m, Math.ceil(between(1, 28))), tnd(between(30, 80)), 'education', pick(['Livres', 'Cours en ligne']), ['formation']);
  }
  // Current month: a few more purchases so a budget is exceeded.
  add(addDays(today, -4), tnd(240), 'shopping', 'Cadeau d’anniversaire', ['cadeau']);
  add(addDays(today, -2), tnd(95), 'shopping', 'Pull');
  // An unusual expense (an alert is created for it below).
  add(addDays(today, -1), tnd(280), 'transport', 'Réparation voiture', ['voiture']);
  return list.sort((a, b) => a.date - b.date);
}

const spentThisMonth = (transactions, categoryId) =>
  transactions
    .filter((t) => t.categoryId === categoryId && monthId(t.date) === monthId(today))
    .reduce((sum, t) => sum + t.amount, 0);

/** Budgets of the previous and current month; the current ones show the 3 states. */
function buildBudgets(transactions) {
  const roundUp = (minor) => Math.ceil(minor / 1000) * 1000; // whole TND
  const current = monthId(today);
  const previous = monthId(new Date(today.getFullYear(), today.getMonth() - 1, 1));
  const base = { food: tnd(550), transport: tnd(250), leisure: tnd(150), bills: tnd(150), shopping: tnd(300) };
  const budgets = [];
  for (const [categoryId, limit] of Object.entries(base)) {
    budgets.push({ month: previous, categoryId, limit });
  }
  budgets.push(
    // About 85 % used: "seuil atteint"
    { month: current, categoryId: 'food', limit: roundUp(spentThisMonth(transactions, 'food') / 0.85) },
    // Over 100 %: "budget dépassé"
    { month: current, categoryId: 'shopping', limit: tnd(300) },
    // Comfortable
    { month: current, categoryId: 'leisure', limit: tnd(150) },
    { month: current, categoryId: 'bills', limit: tnd(150) },
    // Includes the car repair: about 70 %, rounded to 50 TND
    {
      month: current,
      categoryId: 'transport',
      limit: Math.ceil((spentThisMonth(transactions, 'transport') * 1.4) / 50000) * 50000,
    },
  );
  return budgets;
}

function buildPlanned() {
  const next = (d) => day(today.getFullYear(), today.getMonth() + 1, d);
  return [
    { label: 'Loyer', amount: tnd(650), dueDate: next(1), categoryId: 'housing', recurrence: 'monthly', status: 'planned' },
    { label: 'Salle de sport', amount: tnd(60), dueDate: next(3), categoryId: 'leisure', recurrence: 'monthly', status: 'planned' },
    { label: 'Internet', amount: tnd(45), dueDate: next(5), categoryId: 'bills', recurrence: 'monthly', status: 'planned' },
    // Due in 2 days: a reminder appears in the notification centre.
    { label: 'Assurance voiture', amount: tnd(380), dueDate: addDays(today, 2), categoryId: 'transport', recurrence: 'none', status: 'planned' },
    { label: 'Inscription au club de tennis', amount: tnd(120), dueDate: addDays(today, 24), categoryId: 'leisure', recurrence: 'none', status: 'planned' },
  ];
}

// ---------- Writing ----------

async function commit(operations) {
  for (let i = 0; i < operations.length; i += 500) {
    const batch = writeBatch(db);
    operations.slice(i, i + 500).forEach((op) => op(batch));
    await batch.commit();
  }
}

const money = (minor) =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'TND', minimumFractionDigits: 3 }).format(minor / 1000);

async function main() {
  console.log(`Cible : ${prod ? `projet ${config.projectId}` : 'émulateurs locaux'}`);
  const user = await signInDemo();
  const userRef = doc(db, 'users', user.uid);

  // 1. Reset
  const existing = [];
  for (const name of ['transactions', 'budgets', 'planned', 'notifications', 'categories']) {
    existing.push(...(await getDocs(collection(userRef, name))).docs);
  }
  await commit(existing.map((d) => (batch) => batch.delete(d.ref)));

  // 2. Profile (createdAt must not change on update: see firestore.rules)
  const settings = {
    displayName: DEMO.displayName,
    email: DEMO.email,
    currency: 'TND',
    alertThreshold: 80,
    unusualFactor: 3,
    alertsEnabled: { budget_threshold: true, budget_exceeded: true, unusual: true, planned_due: true },
  };
  const profile = await getDoc(userRef);
  const transactions = buildTransactions();
  const budgets = buildBudgets(transactions);
  const planned = buildPlanned();
  const txCol = collection(userRef, 'transactions');

  const operations = [
    profile.exists()
      ? (batch) => batch.update(userRef, settings)
      : (batch) => batch.set(userRef, { ...settings, createdAt: serverTimestamp() }),
    ...Object.entries(CATEGORIES).map(([id, c]) => (batch) => batch.set(doc(userRef, 'categories', id), c)),
    ...budgets.map((b) => (batch) =>
      batch.set(doc(userRef, 'budgets', `${b.month.replace('-', '')}_${b.categoryId}`), b)),
    ...planned.map((p) => (batch) =>
      batch.set(doc(collection(userRef, 'planned')), { ...p, dueDate: Timestamp.fromDate(p.dueDate) })),
  ];

  let unusual;
  for (const t of transactions) {
    const ref = doc(txCol);
    if (t.description === 'Réparation voiture') unusual = { ref, t };
    operations.push((batch) =>
      batch.set(ref, { ...t, date: Timestamp.fromDate(t.date), createdAt: serverTimestamp() }));
  }

  // 3. The unusual-expense alert, worded like the app's (only manual entries trigger it live).
  if (unusual) {
    const since = new Date(unusual.t.date.getFullYear(), unusual.t.date.getMonth() - 3, unusual.t.date.getDate());
    const previous = transactions.filter(
      (t) => t !== unusual.t && t.categoryId === 'transport' && t.date >= since && t.date <= unusual.t.date,
    );
    const average = Math.round(previous.reduce((s, t) => s + t.amount, 0) / previous.length);
    const ratio = (unusual.t.amount / average).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    operations.push((batch) =>
      batch.set(doc(userRef, 'notifications', `unusual_${unusual.ref.id}`), {
        type: 'unusual',
        message:
          `« ${unusual.t.description} » : ${money(unusual.t.amount)} en Transport, soit ${ratio} fois ` +
          `votre dépense moyenne dans cette catégorie sur 3 mois (${money(average)}).`,
        read: false,
        createdAt: serverTimestamp(),
      }));
  }

  await commit(operations);
  console.log(
    `OK : ${transactions.length} transactions, ${budgets.length} budgets, ${planned.length} dépenses planifiées.\n` +
      `Connexion : ${DEMO.email} / ${DEMO.password}\n` +
      'Les alertes de budget et les rappels d’échéance sont créés par l’application à la connexion.',
  );
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
