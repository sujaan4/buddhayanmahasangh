import {
  auth,
  authErrorMessage,
  browserLocalPersistence,
  db,
  doc,
  firebaseReady,
  firebaseSetupMessage,
  getDoc,
  getIdTokenResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  setMessage,
  signInWithEmailAndPassword,
  signOut
} from "../firebase.js";

const form = document.querySelector("#login-form");
const status = document.querySelector("#login-status");
const resetButton = document.querySelector("#reset-password");
let signInInProgress = false;
let restoringSession = false;

function nextDestination(isAdmin) {
  const requested = new URLSearchParams(location.search).get("next");
  if (requested === "admin.html") return isAdmin ? requested : "dashboard.html";
  if (["events.html", "dashboard.html"].includes(requested)) return requested;
  return "dashboard.html";
}

async function restoreSession(user) {
  if (!form || !status || !db || signInInProgress || restoringSession) return;
  restoringSession = true;
  const button = form.querySelector('button[type="submit"]');
  if (button) button.disabled = true;
  setMessage(status, "Restoring your sign-in…");

  try {
    if (!user.emailVerified) {
      await signOut(auth);
      setMessage(status, "Your email is not verified. Sign in to request another verification link.", "error");
      return;
    }

    const profile = await getDoc(doc(db, "users", user.uid));
    if (!profile.exists()) {
      await signOut(auth);
      setMessage(status, "This account has no membership profile yet. Please contact the Mahavihar for help.", "error");
      return;
    }

    const token = await getIdTokenResult(user);
    location.replace(nextDestination(token.claims.admin === true));
  } catch (error) {
    setMessage(status, authErrorMessage(error), "error");
  } finally {
    restoringSession = false;
    if (button) button.disabled = false;
  }
}

if (form && status) {
  if (auth && db) {
    onAuthStateChanged(auth, (user) => {
      if (user) void restoreSession(user);
    });
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!firebaseReady || !auth || !db) {
      setMessage(status, firebaseSetupMessage(), "error");
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    const values = new FormData(form);
    button.disabled = true;
    signInInProgress = true;
    setMessage(status, "Signing in…");

    try {
      await setPersistence(auth, browserLocalPersistence);
      const credential = await signInWithEmailAndPassword(
        auth,
        String(values.get("email")).trim(),
        String(values.get("password"))
      );
      if (!credential.user.emailVerified) {
        await sendEmailVerification(credential.user);
        await signOut(auth);
        setMessage(status, "Your email is not verified. We sent a verification link; verify it and sign in again.", "error");
        return;
      }
      const profile = await getDoc(doc(db, "users", credential.user.uid));
      if (!profile.exists()) {
        await signOut(auth);
        setMessage(status, "This account has no membership profile yet. Please contact the Mahavihar for help.", "error");
        return;
      }
      const token = await getIdTokenResult(credential.user, true);
      location.assign(nextDestination(token.claims.admin === true));
    } catch (error) {
      setMessage(status, authErrorMessage(error), "error");
    } finally {
      signInInProgress = false;
      button.disabled = false;
    }
  });
}

if (resetButton && form && status) {
  resetButton.addEventListener("click", async () => {
    if (!firebaseReady || !auth) {
      setMessage(status, firebaseSetupMessage(), "error");
      return;
    }
    const email = String(new FormData(form).get("email") || "").trim();
    if (!email) {
      form.elements.email.focus();
      setMessage(status, "Enter your email address first, then request a password reset.", "error");
      return;
    }
    resetButton.disabled = true;
    try {
      await sendPasswordResetEmail(auth, email);
      setMessage(status, "If an account exists for that address, a password reset email has been sent.", "success");
    } catch (error) {
      setMessage(status, authErrorMessage(error), "error");
    } finally {
      resetButton.disabled = false;
    }
  });
}
