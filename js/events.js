import {
  auth,
  authErrorMessage,
  collection,
  db,
  doc,
  eventIsUpcoming,
  firebaseReady,
  firebaseSetupMessage,
  getDoc,
  getDocs,
  onAuthStateChanged,
  query,
  runTransaction,
  serverTimestamp,
  setMessage,
  where
} from "../firebase.js";

const list = document.querySelector("#events-list");
const status = document.querySelector("#events-status");
let currentUser = null;
let events = [];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function imageUrl(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function displayDate(event) {
  const date = event.eventDateTime?.toDate?.();
  return date ? new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" }).format(date) : `${event.eventDate} ${event.eventTime}`;
}

async function loadEvents() {
  if (!firebaseReady || !db) {
    list.innerHTML = `<p class="community-empty">${escapeHtml(firebaseSetupMessage())}</p>`;
    return;
  }
  try {
    const snapshot = await getDocs(query(collection(db, "events"), where("status", "==", "published")));
    events = snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() }))
      .filter(eventIsUpcoming)
      .sort((a, b) => (a.eventDateTime?.toMillis?.() || 0) - (b.eventDateTime?.toMillis?.() || 0));
    await renderEvents();
  } catch (error) {
    list.innerHTML = `<p class="community-empty">Events could not be loaded.</p>`;
    setMessage(status, authErrorMessage(error), "error");
  }
}

async function renderEvents() {
  if (!events.length) {
    list.innerHTML = '<p class="community-empty">No upcoming events are available right now. Please check back soon.</p>';
    return;
  }
  const cards = await Promise.all(events.map(async (item) => {
    const upcoming = eventIsUpcoming(item);
    const capacity = item.capacity == null
      ? "No capacity limit"
      : `${Math.max(0, item.capacity - item.registrationCount)} seats remaining`;
    let registration = null;
    if (currentUser && db) {
      const registrationDoc = await getDoc(doc(db, "eventRegistrations", `${item.id}_${currentUser.uid}`));
      registration = registrationDoc.exists() ? registrationDoc.data() : null;
    }
    let action;
    if (!upcoming) {
      action = '<span class="event-status">Registration closed</span>';
    } else if (registration) {
      action = `<span class="event-status">${registration.registrationStatus === "registered" ? "You are registered" : "Registration already closed"}</span>`;
    } else if (item.capacity != null && item.registrationCount >= item.capacity) {
      action = '<span class="event-status">Fully booked</span>';
    } else if (!currentUser) {
      action = `<a class="community-button" href="login.html?next=events.html">Sign in to register</a>`;
    } else if (!currentUser.emailVerified) {
      action = '<a class="community-button" href="dashboard.html">Verify email to register</a>';
    } else {
      action = `<button class="community-button" type="button" data-register="${escapeHtml(item.id)}">Register free</button>`;
    }
    const image = imageUrl(item.imageUrl);
    return `<article class="event-card">${image ? `<img class="event-card-image" src="${escapeHtml(image)}" alt="">` : ""}<div class="event-card-content">
      <h2>${escapeHtml(item.eventName)}</h2><p>${escapeHtml(item.description)}</p>
      <div class="event-meta"><span>${escapeHtml(displayDate(item))}</span><span>${escapeHtml(item.location)}</span><span>${escapeHtml(capacity)}</span></div>${action}
    </div></article>`;
  }));
  list.innerHTML = cards.join("");
  list.querySelectorAll("[data-register]").forEach((button) => {
    button.addEventListener("click", () => registerForEvent(button.dataset.register, button));
  });
}

async function registerForEvent(eventId, button) {
  if (!currentUser || !db) {
    location.assign("login.html?next=events.html");
    return;
  }
  button.disabled = true;
  setMessage(status, "Reserving your place…");
  const eventRef = doc(db, "events", eventId);
  const registrationRef = doc(db, "eventRegistrations", `${eventId}_${currentUser.uid}`);
  const userRef = doc(db, "users", currentUser.uid);

  try {
    await runTransaction(db, async (transaction) => {
      const [eventSnapshot, registrationSnapshot, userSnapshot] = await Promise.all([
        transaction.get(eventRef),
        transaction.get(registrationRef),
        transaction.get(userRef)
      ]);
      if (!eventSnapshot.exists() || !userSnapshot.exists()) throw new Error("The event or membership profile is no longer available.");
      const eventData = eventSnapshot.data();
      const member = userSnapshot.data();
      if (registrationSnapshot.exists()) throw new Error("A registration already exists for this event.");
      if (!currentUser.emailVerified) throw new Error("Verify your email address before registering.");
      if (member.membershipStatus !== "active") throw new Error("Your membership is inactive. Contact the Mahavihar for help.");
      if (eventData.status !== "published" || !eventIsUpcoming(eventData)) throw new Error("Registration for this event is closed.");
      if (eventData.capacity != null && eventData.registrationCount >= eventData.capacity) throw new Error("This event is fully booked.");

      transaction.set(registrationRef, {
        userId: currentUser.uid,
        eventId,
        eventName: eventData.eventName,
        eventDateTime: eventData.eventDateTime,
        eventTime: eventData.eventTime,
        location: eventData.location,
        memberName: member.fullName,
        memberEmail: member.email,
        membershipId: member.membershipId,
        registeredAt: serverTimestamp(),
        registrationStatus: "registered"
      });
      transaction.update(eventRef, { registrationCount: eventData.registrationCount + 1 });
    });
    setMessage(status, "You are registered. Your place has been confirmed.", "success");
    await loadEvents();
  } catch (error) {
    setMessage(status, authErrorMessage(error), "error");
    button.disabled = false;
  }
}

if (list && status) {
  if (firebaseReady && auth) {
    onAuthStateChanged(auth, (user) => {
      currentUser = user;
      loadEvents();
    });
  } else {
    loadEvents();
  }
}
