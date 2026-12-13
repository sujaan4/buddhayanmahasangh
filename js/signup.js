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
} from "../firebase.js";

const form = document.querySelector("#membership-form");
const status = document.querySelector("#membership-status");
const resendButton = document.querySelector("#resend-verification");
let createdUser = null;
let sendingVerification = false;

if (form && status) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = form.querySelector('button[type="submit"]');
    const values = new FormData(form);
    const password = String(values.get("password") || "");
    const confirmPassword = String(values.get("confirmPassword") || "");
    const fullName = String(values.get("full_name") || "").trim();
    const phone = String(values.get("phone") || "").trim();
    const qualification = String(values.get("qualification") || "").trim();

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
    if (!fullName || fullName.length > 100) {
      setMessage(status, "Enter your full name (up to 100 characters).", "error");
      return;
    }
    if (phone.length < 7 || phone.length > 20) {
      setMessage(status, "Enter a phone number between 7 and 20 characters.", "error");
      return;
    }
    if (!qualification || qualification.length > 100) {
      setMessage(status, "Select a valid qualification.", "error");
      return;
    }
    if (values.get("consent") !== "on") {
      setMessage(status, "Please confirm the registration consent.", "error");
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
      await updateProfile(user, { displayName: fullName });
      await setDoc(doc(db, "users", user.uid), {
        fullName,
        email: user.email,
        phone,
        dateOfBirth: String(values.get("date_of_birth") || ""),
        qualification,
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

    createdUser = user;
    if (resendButton) {
      resendButton.hidden = false;
      resendButton.disabled = true;
    }

    try {
      await sendEmailVerification(user);
      setMessage(status, "Firebase accepted a verification email request. Check your inbox and spam folder, then sign in after verifying.", "success");
      form.reset();
    } catch (error) {
      setMessage(
        status,
        `Your account and membership are ready, but the verification email could not be sent (${authErrorMessage(error)}). You can try resending below.`,
        "error"
      );
    } finally {
      submit.disabled = false;
      if (resendButton) resendButton.disabled = false;
    }
  });
}

if (form && status && resendButton) {
  resendButton.addEventListener("click", async () => {
    if (!createdUser || sendingVerification) return;

    sendingVerification = true;
    resendButton.disabled = true;
    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    setMessage(status, "Sending a verification email…");

    try {
      await sendEmailVerification(createdUser);
      setMessage(status, "Firebase accepted another verification email request. Check your inbox and spam folder.", "success");
    } catch (error) {
      setMessage(status, `The verification email could not be sent (${authErrorMessage(error)}). Please try again later.`, "error");
    } finally {
      sendingVerification = false;
      resendButton.disabled = false;
      if (submit) submit.disabled = false;
    }
  });
}
