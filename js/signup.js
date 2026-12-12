import {
  auth,
  authErrorMessage,
  createUserWithEmailAndPassword,
  db,
  deleteUser,
  doc,
  firebaseReady,
  firebaseSetupMessage,
  sendEmailVerification,
  serverTimestamp,
  setDoc,
  setMessage,
  updateProfile
} from "./firebase-client.js";

const form = document.querySelector("#membership-form");
const status = document.querySelector("#membership-status");

if (form && status) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = form.querySelector('button[type="submit"]');
    const values = new FormData(form);
    const password = String(values.get("password") || "");
    const confirmPassword = String(values.get("confirmPassword") || "");

    if (!firebaseReady || !auth || !db) {
      setMessage(status, firebaseSetupMessage(), "error");
      return;
    }
    if (password.length < 8) {
      setMessage(status, "Use a password with at least 8 characters.", "error");
      return;
    }
    if (password !== confirmPassword) {
      setMessage(status, "The passwords do not match.", "error");
      return;
    }

    submit.disabled = true;
    setMessage(status, "Creating your account and free membership…");
    let user;

    try {
      const credential = await createUserWithEmailAndPassword(
        auth,
        String(values.get("email")).trim(),
        password
      );
      user = credential.user;
      const fullName = String(values.get("full_name")).trim();
      await updateProfile(user, { displayName: fullName });
      await setDoc(doc(db, "users", user.uid), {
        fullName,
        email: user.email,
        phone: String(values.get("phone")).trim(),
        dateOfBirth: String(values.get("date_of_birth") || ""),
        qualification: String(values.get("qualification") || ""),
        address: String(values.get("address") || "").trim(),
        consent: values.get("consent") === "on",
        membershipId: `BM-${user.uid}`,
        membershipStatus: "active",
        role: "member",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      if (user) {
        try {
          await deleteUser(user);
        } catch (cleanupError) {
          setMessage(
            status,
            `Your account was created but the membership profile could not be saved (${authErrorMessage(error)}). Cleanup also failed (${authErrorMessage(cleanupError)}); please contact the Mahavihar before trying again.`,
            "error"
          );
          submit.disabled = false;
          return;
        }
      }
      setMessage(status, authErrorMessage(error), "error");
      submit.disabled = false;
      return;
    }

    try {
      await sendEmailVerification(user);
      setMessage(status, "Your free membership is active. Check your email to verify your account, then sign in.", "success");
      form.reset();
    } catch (error) {
      setMessage(
        status,
        `Your account and membership are ready, but the verification email could not be sent (${authErrorMessage(error)}). Sign in to request another email.`,
        "error"
      );
    } finally {
      submit.disabled = false;
    }
  });
}
