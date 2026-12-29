/* Orb internal: live trader feed for the Model Book.
   ------------------------------------------------
   Loads the Firebase SDK directly, so the dev site's js/firebase.js stub
   (which turns Auth/Firestore off on dev) does not apply to this page.
   Uses the default Firebase app — the same Auth persistence as js/firebase.js
   on the main website — so a Google sign-in here is the same session as the
   rest of Orb Analytics, and vice versa.
   The web config below is the public client config from js/firebase.js
   (not a secret). What keeps trades private is the Firestore rules:
   trader_* is readable only by signed-in staff: users listed in staff/{uid}
   or, with a verified email, in staff_emails/{lowercase email},
   and no browser can write it. The trading bot writes with the Admin SDK.

   Publishes window.OrbLive and fires a window 'orb-live' event with
   { status, user, orders, statusDoc, events, error } whenever anything changes.
   status: 'loading' | 'signed-out' | 'not-staff' | 'live' | 'error'
*/
import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signOut,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';
import { getFirestore, collection, doc, getDoc, onSnapshot, query, orderBy, limit } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: "AIzaSyCvtE91aea6sACryP_sBEKF1mD7zNBlaBs",
  authDomain: "orb-analytics-7d212.firebaseapp.com",
  projectId: "orb-analytics-7d212",
  storageBucket: "orb-analytics-7d212.firebasestorage.app",
  messagingSenderId: "1035099165596",
  appId: "1:1035099165596:web:11ab9349e5cc661aa16e59",
  measurementId: "G-FHRKJ4YP4K"
};

// Default app so Auth persistence matches the main website (js/firebase.js).
const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const state = { status: 'loading', user: null, orders: [], statusDoc: null, events: [], error: null };
let unsubs = [];

function publicUser(user) {
  if (!user) return null;
  return {
    uid: user.uid,
    email: user.email || '',
    name: user.displayName || '',
    displayName: user.displayName || '',
    photoURL: user.photoURL || ''
  };
}

function syncSiteAuth(user) {
  window.currentUser = user || null;
  if (window.updateAuthUI) window.updateAuthUI(user || null);
}

function emit() {
  window.dispatchEvent(new CustomEvent('orb-live', { detail: Object.assign({}, state) }));
}

function stopListening() {
  unsubs.forEach((u) => { try { u(); } catch (e) {} });
  unsubs = [];
}

function fail(err) {
  state.status = 'error';
  state.error = err && err.code ? err.code : String(err && err.message ? err.message : err);
  emit();
}

function listen() {
  unsubs.push(onSnapshot(
    // no limit: the account totals need every order
    query(collection(db, 'trader_orders'), orderBy('updated_at', 'desc')),
    (snap) => { state.orders = snap.docs.map((d) => d.data()); state.status = 'live'; emit(); },
    fail
  ));
  unsubs.push(onSnapshot(
    doc(db, 'trader_status', 'bot'),
    (snap) => { state.statusDoc = snap.exists() ? snap.data() : null; emit(); },
    fail
  ));
  unsubs.push(onSnapshot(
    query(collection(db, 'trader_events'), orderBy('at', 'desc'), limit(50)),
    (snap) => { state.events = snap.docs.map((d) => d.data()); emit(); },
    fail
  ));
}

// Staff = staff/{uid} exists, or staff_emails/{lowercase email} exists and the email is verified.
// The rules only let a signed-in user read their own staff doc, so "exists" here means "I am staff".
async function existsOrDenied(ref) {
  try {
    return (await getDoc(ref)).exists();
  } catch (err) {
    if (err && err.code === 'permission-denied') return false;
    throw err;
  }
}

async function isStaffUser(user) {
  if (await existsOrDenied(doc(db, 'staff', user.uid))) return true;
  const email = (user.email || '').trim().toLowerCase();
  if (email && user.emailVerified) return existsOrDenied(doc(db, 'staff_emails', email));
  return false;
}

onAuthStateChanged(auth, async (user) => {
  stopListening();
  syncSiteAuth(user);
  state.user = publicUser(user);
  state.orders = []; state.statusDoc = null; state.events = []; state.error = null;
  if (!user) {
    state.status = 'signed-out';
    emit();
    return;
  }
  state.status = 'loading';
  emit();
  try {
    const staff = await isStaffUser(user);
    if (!staff) {
      state.status = 'not-staff';
      emit();
      return;
    }
    listen();
  } catch (err) {
    // permission-denied here means the rules are not deployed yet, or this user is not staff
    state.status = err && err.code === 'permission-denied' ? 'not-staff' : 'error';
    state.error = err && err.code ? err.code : String(err);
    emit();
  }
});

function signInWithGoogle() {
  return signInWithPopup(auth, new GoogleAuthProvider()).catch((err) => {
    if (err && err.code === 'auth/popup-closed-by-user') return;
    fail(err);
    throw err;
  });
}

function signOutAndClear() {
  stopListening();
  syncSiteAuth(null);
  state.user = null;
  state.orders = [];
  state.statusDoc = null;
  state.events = [];
  state.error = null;
  state.status = 'signed-out';
  emit();
  return signOut(auth);
}

window.OrbLive = {
  get state() { return Object.assign({}, state); },
  signIn: signInWithGoogle,
  signOut: signOutAndClear
};

// Sidebar / auth-modal helpers used by js/nav.js on this page.
window.orbSignInWithGoogle = signInWithGoogle;
window.orbSignIn = (email, password) => signInWithEmailAndPassword(auth, email, password);
window.orbSignUp = (email, password) => createUserWithEmailAndPassword(auth, email, password);
window.orbResetPassword = (email) => sendPasswordResetEmail(auth, email, { url: location.origin + '/' });
window.orbSignOut = signOutAndClear;

emit();
