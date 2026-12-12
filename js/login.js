import {
  auth,
  authErrorMessage,
  db,
  doc,
  firebaseReady,
  firebaseSetupMessage,
  getDoc,
  getIdTokenResult,
  sendEmailVerification,
  sendPasswordResetEmail,
  setMessage,
  signInWithEmailAndPassword,
  signOut
} from "./firebase-client.js";

const form = document.querySelector("#login-form");
const status = document.querySelector("#login-status");
const resetButton = document.querySelector("#reset-password");

function nextDestination(isAdmin) {
  const requested = new URLSearchParams(location.search).get("next");
  if (["events.html", "dashboard.html", "admin.html"].includes(requested)) return requested;
  return isAdmin ? "admin.html" : "dashboard.html";
}

if (form && status) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!firebaseReady || !auth || !db) {
      setMessage(status, firebaseSetupMessage(), "error");
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    const values = new FormData(form);
    button.disabled = true;
    setMessage(status, "Signing in…");

    try {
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
