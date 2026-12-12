import {
  auth,
  authErrorMessage,
  collection,
  db,
  doc,
  eventIsUpcoming,
  formatDate,
  getDoc,
  getDocs,
  getIdTokenResult,
  onAuthStateChanged,
  query,
  runTransaction,
  sendEmailVerification,
  serverTimestamp,
  setMessage,
  signOut,
  updateDoc,
  where
} from "./firebase-client.js";

const status = document.querySelector("#dashboard-status");
const profileForm = document.querySelector("#profile-form");
const registrationsNode = document.querySelector("#my-registrations");
const upcomingNode = document.querySelector("#dashboard-upcoming");
let currentUser = null;
let profile = null;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

async function loadDashboard(user) {
  currentUser = user;
  if (!user) {
    location.replace("login.html?next=dashboard.html");
    return;
  }
  try {
    const [profileSnapshot, eventSnapshot, registrationSnapshot, token] = await Promise.all([
      getDoc(doc(db, "users", user.uid)),
      getDocs(query(collection(db, "events"), where("status", "==", "published"))),
      getDocs(query(collection(db, "eventRegistrations"), where("userId", "==", user.uid))),
      getIdTokenResult(user)
    ]);
    if (!profileSnapshot.exists()) {
      await signOut(auth);
      location.replace("login.html");
      return;
    }

    profile = profileSnapshot.data();
    document.querySelector("#welcome-heading").textContent = `Welcome, ${profile.fullName}`;
    document.querySelector("#membership-id").textContent = profile.membershipId;
    document.querySelector("#membership-status").textContent = profile.membershipStatus;
    document.querySelector("#verification-notice").hidden = user.emailVerified;
    document.querySelector("#admin-link").hidden = token.claims.admin !== true;

    for (const [field, value] of Object.entries({
      fullName: profile.fullName,
      email: profile.email,
      phone: profile.phone,
      dateOfBirth: profile.dateOfBirth,
      qualification: profile.qualification,
      address: profile.address
    })) {
      profileForm.elements[field].value = value || "";
    }

    const upcoming = eventSnapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .filter(eventIsUpcoming)
      .sort((a, b) => a.eventDateTime.toMillis() - b.eventDateTime.toMillis());
    upcomingNode.innerHTML = upcoming.length
      ? upcoming.slice(0, 6).map((item) => `<article class="event-card"><div class="event-card-content">
          <h2>${escapeHtml(item.eventName)}</h2><p>${escapeHtml(item.description)}</p>
          <div class="event-meta"><span>${escapeHtml(formatDate(item.eventDateTime, { dateStyle: "long", timeStyle: "short" }))}</span><span>${escapeHtml(item.location)}</span></div>
          <a class="community-button" href="events.html">View event</a>
        </div></article>`).join("")
      : '<p class="community-empty">There are no upcoming published events right now.</p>';

    const registrations = registrationSnapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .sort((a, b) => (b.registeredAt?.toMillis?.() || 0) - (a.registeredAt?.toMillis?.() || 0));
    if (!registrations.length) {
      registrationsNode.innerHTML = '<p class="community-empty">You have not registered for an event yet. <a class="community-link" href="events.html">Browse upcoming events</a>.</p>';
      return;
    }
    registrationsNode.innerHTML = `<table class="community-table"><thead><tr><th>Event</th><th>Date</th><th>Registered</th><th>Status</th><th>Action</th></tr></thead><tbody>${registrations.map((item) => {
      const eventDate = item.eventDateTime?.toDate?.();
      const cancellable = item.registrationStatus === "registered"
        && eventDate?.getTime() > Date.now();
      return `<tr><td>${escapeHtml(item.eventName)}</td><td>${escapeHtml(formatDate(item.eventDateTime, { dateStyle: "medium", timeStyle: "short" }))}</td><td>${escapeHtml(formatDate(item.registeredAt))}</td><td>${escapeHtml(item.registrationStatus)}</td><td>${cancellable ? `<button class="community-button danger" type="button" data-cancel="${escapeHtml(item.id)}">Cancel</button>` : "—"}</td></tr>`;
    }).join("")}</tbody></table>`;
    registrationsNode.querySelectorAll("[data-cancel]").forEach((button) => {
      button.addEventListener("click", () => cancelRegistration(button.dataset.cancel, button));
    });
  } catch (error) {
    setMessage(status, authErrorMessage(error), "error");
  }
}

async function cancelRegistration(registrationId, button) {
  if (!currentUser) return;
  button.disabled = true;
  setMessage(status, "Cancelling your event registration…");
  const registrationRef = doc(db, "eventRegistrations", registrationId);
  try {
    await runTransaction(db, async (transaction) => {
      const registrationSnapshot = await transaction.get(registrationRef);
      if (!registrationSnapshot.exists()) throw new Error("This registration no longer exists.");
      const registration = registrationSnapshot.data();
      const eventRef = doc(db, "events", registration.eventId);
      const eventSnapshot = await transaction.get(eventRef);
      if (!eventSnapshot.exists()) throw new Error("This event is no longer available.");
      const event = eventSnapshot.data();
      if (registration.registrationStatus !== "registered") throw new Error("This registration is already cancelled.");
      if (event.status !== "published" || !eventIsUpcoming(event)) throw new Error("This event can no longer be cancelled online.");
      transaction.update(registrationRef, {
        registrationStatus: "cancelled",
        cancelledAt: serverTimestamp()
      });
      transaction.update(eventRef, { registrationCount: event.registrationCount - 1 });
    });
    setMessage(status, "Your registration has been cancelled.", "success");
    await loadDashboard(currentUser);
  } catch (error) {
    setMessage(status, authErrorMessage(error), "error");
    button.disabled = false;
  }
}

profileForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser || !profile) return;
  const button = profileForm.querySelector('button[type="submit"]');
  const values = new FormData(profileForm);
  button.disabled = true;
  try {
    await updateDoc(doc(db, "users", currentUser.uid), {
      fullName: String(values.get("fullName")).trim(),
      phone: String(values.get("phone")).trim(),
      dateOfBirth: String(values.get("dateOfBirth") || ""),
      qualification: String(values.get("qualification") || "").trim(),
      address: String(values.get("address") || "").trim(),
      updatedAt: serverTimestamp()
    });
    setMessage(status, "Your profile has been updated.", "success");
    await loadDashboard(currentUser);
  } catch (error) {
    setMessage(status, authErrorMessage(error), "error");
  } finally {
    button.disabled = false;
  }
});

document.querySelector("#resend-verification")?.addEventListener("click", async () => {
  if (!currentUser) return;
  try {
    await sendEmailVerification(currentUser);
    setMessage(status, "A new verification email has been sent.", "success");
  } catch (error) {
    setMessage(status, authErrorMessage(error), "error");
  }
});

document.querySelector("#logout-button")?.addEventListener("click", async () => {
  try {
    await signOut(auth);
    location.assign("login.html");
  } catch (error) {
    setMessage(status, authErrorMessage(error), "error");
  }
});

if (auth && db) {
  onAuthStateChanged(auth, (user) => {
    if (user) loadDashboard(user);
    else location.replace("login.html?next=dashboard.html");
  });
} else {
  setMessage(status, "Firebase is not configured. Add your project values before signing in.", "error");
}
