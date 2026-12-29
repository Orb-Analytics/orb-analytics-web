// Dev-only stub for js/firebase.js.
//
// Swapped in by .github/workflows/firebase-hosting-dev.yml at deploy time, in place
// of the real js/firebase.js, which initializes Auth/Firestore/Analytics against the
// PRODUCTION Firebase project (orb-analytics-7d212). This file is never committed over
// the real one in the repo -- it only ever overwrites js/firebase.js inside the
// ephemeral dev-deploy runner's working copy, right before that copy is uploaded to
// the orb-analytics-dev Hosting site.
//
// It re-exports every name the real js/firebase.js exports (checked dynamically by the
// workflow step that swaps this in, so a new export added to the real file later gets
// caught instead of silently missing here) so no page throws an import error, but none
// of them talk to the production backend.
//
// Every page needs a signed-in visitor (js/gate.js), so signing in here is pretend: any
// email and password work, Google signs in without its popup, and the "account" is only
// an email in this browser's localStorage. Passwords are not kept, and a
// password reset sends no email. Saving a bet fails
// loudly instead of writing real rows into the production database.

const DISABLED = () => {
  throw new Error('Disabled on the dev site: Firestore is not available here.');
};

const KEY = 'orb-dev-user';
const listeners = new Set();
let user = null;
try { user = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}

function setUser(next) {
  user = next;
  try {
    if (user) localStorage.setItem(KEY, JSON.stringify(user));
    else localStorage.removeItem(KEY);
  } catch (e) {}
  listeners.forEach(callback => callback(user));
  return { user };
}

export async function signUp(email)      { return setUser({ uid: 'dev', email, displayName: '' }); }
export async function signIn(email)      { return setUser({ uid: 'dev', email, displayName: '' }); }
export async function signInWithGoogle() { return setUser({ uid: 'dev', email: 'dev@example.com', displayName: 'Dev Tester' }); }
export async function resetPassword()    {} // no email is sent
export async function logOut()           { setUser(null); }
export function onAuthChange(callback) {
  listeners.add(callback);
  Promise.resolve().then(() => callback(user)); // like Firebase, never before the caller has finished
  return () => listeners.delete(callback);
}
export function currentUser()            { return user; }
export async function saveBet()          { return DISABLED(); }
export async function loadBets()         { return null; }
export async function deleteBet()        { return DISABLED(); }
export async function deleteAllBets()    { return DISABLED(); }
