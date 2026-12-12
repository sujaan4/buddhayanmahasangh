import {
  auth,
  authErrorMessage,
  collection,
  db,
  doc,
  downloadCsv,
  firebaseReady,
  formatDate,
  getDocs,
  getDownloadURL,
  getIdTokenResult,
  ref,
  onAuthStateChanged,
  serverTimestamp,
  setMessage,
  signOut,
  storage,
  Timestamp,
  updateDoc,
  uploadBytes,
  setDoc
} from "./firebase-client.js";

const status = document.querySelector("#admin-status");
const content = document.querySelector("#admin-content");
const eventForm = document.querySelector("#event-form");
const eventFormStatus = document.querySelector("#event-form-status");
let users = [];
let events = [];
let registrations = [];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function setTableMessage(node, message) {
  node.innerHTML = `<p class="community-empty">${escapeHtml(message)}</p>`;
}

async function loadAdminData() {
  const [userSnapshot, eventSnapshot, registrationSnapshot] = await Promise.all([
    getDocs(collection(db, "users")),
    getDocs(collection(db, "events")),
    getDocs(collection(db, "eventRegistrations"))
  ]);
  users = userSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  events = eventSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  registrations = registrationSnapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
  renderStats();
  renderMembers();
  renderEvents();
  renderRegistrations();
}

function renderStats() {
  const active = users.filter((user) => user.membershipStatus === "active").length;
  const inactive = users.length - active;
  const published = events.filter((event) => event.status === "published").length;
  const registered = registrations.filter((item) => item.registrationStatus === "registered").length;
  document.querySelector("#admin-stats").innerHTML = [
    ["Registered users", users.length],
    ["Active members", active],
    ["Inactive members", inactive],
    ["Published events", published],
    ["Current registrations", registered]
  ].map(([label, count]) => `<div class="community-stat"><strong>${count}</strong><span>${label}</span></div>`).join("");
}

function renderMembers() {
  const node = document.querySelector("#members-table");
  const term = document.querySelector("#member-search").value.trim().toLowerCase();
  const matches = users.filter((user) => [user.fullName, user.email, user.membershipId]
    .some((value) => String(value || "").toLowerCase().includes(term)));
  if (!matches.length) return setTableMessage(node, "No members match this search.");
  node.innerHTML = `<table class="community-table"><thead><tr><th>Name / Email</th><th>Membership ID</th><th>Joined</th><th>Status</th><th>Actions</th></tr></thead><tbody>${matches.map((user) => `<tr>
    <td>${escapeHtml(user.fullName)}<br>${escapeHtml(user.email)}</td><td>${escapeHtml(user.membershipId)}</td><td>${escapeHtml(formatDate(user.createdAt))}</td><td>${escapeHtml(user.membershipStatus)}</td>
    <td><div class="community-actions"><button class="community-button secondary" type="button" data-view-member="${escapeHtml(user.id)}">View</button><button class="community-button" type="button" data-toggle-member="${escapeHtml(user.id)}" data-status="${user.membershipStatus === "active" ? "inactive" : "active"}">${user.membershipStatus === "active" ? "Deactivate" : "Activate"}</button></div></td>
  </tr>`).join("")}</tbody></table>`;
  node.querySelectorAll("[data-toggle-member]").forEach((button) => {
    button.addEventListener("click", () => changeMemberStatus(button.dataset.toggleMember, button.dataset.status, button));
  });
  node.querySelectorAll("[data-view-member]").forEach((button) => {
    button.addEventListener("click", () => showMember(button.dataset.viewMember));
  });
}

function showMember(userId) {
  const user = users.find((item) => item.id === userId);
  if (!user) return;
  const dialog = document.querySelector("#member-detail");
  dialog.querySelector(".member-detail-content").innerHTML = `<dl>
    <dt>Name</dt><dd>${escapeHtml(user.fullName)}</dd><dt>Email</dt><dd>${escapeHtml(user.email)}</dd>
    <dt>Phone</dt><dd>${escapeHtml(user.phone)}</dd><dt>Membership ID</dt><dd>${escapeHtml(user.membershipId)}</dd>
    <dt>Status</dt><dd>${escapeHtml(user.membershipStatus)}</dd><dt>Joined</dt><dd>${escapeHtml(formatDate(user.createdAt))}</dd>
    <dt>Date of birth</dt><dd>${escapeHtml(user.dateOfBirth || "—")}</dd><dt>Qualification</dt><dd>${escapeHtml(user.qualification || "—")}</dd>
    <dt>Address</dt><dd>${escapeHtml(user.address || "—")}</dd>
  </dl>`;
  dialog.showModal();
}

async function changeMemberStatus(userId, membershipStatus, button) {
  button.disabled = true;
  try {
    await updateDoc(doc(db, "users", userId), { membershipStatus, updatedAt: serverTimestamp() });
    setMessage(status, `Membership ${membershipStatus === "active" ? "activated" : "deactivated"}.`, "success");
    await loadAdminData();
  } catch (error) {
    setMessage(status, authErrorMessage(error), "error");
    button.disabled = false;
  }
}

function renderEvents() {
  const node = document.querySelector("#admin-events-table");
  if (!events.length) return setTableMessage(node, "No events have been created yet.");
  node.innerHTML = `<table class="community-table"><thead><tr><th>Event</th><th>Date</th><th>Location</th><th>Seats</th><th>Status</th><th>Actions</th></tr></thead><tbody>${events.map((item) => `<tr>
    <td>${escapeHtml(item.eventName)}</td><td>${escapeHtml(formatDate(item.eventDateTime, { dateStyle: "medium", timeStyle: "short" }))}</td><td>${escapeHtml(item.location)}</td>
    <td>${item.capacity == null ? `Unlimited (${item.registrationCount})` : `${item.registrationCount} / ${item.capacity}`}</td><td>${escapeHtml(item.status)}</td>
    <td><div class="community-actions"><button class="community-button secondary" type="button" data-edit-event="${escapeHtml(item.id)}">Edit</button>${item.status !== "deleted" ? `<button class="community-button danger" type="button" data-delete-event="${escapeHtml(item.id)}">Delete</button>` : ""}<button class="community-button secondary" type="button" data-show-participants="${escapeHtml(item.id)}">Participants</button></div></td>
  </tr>`).join("")}</tbody></table>`;
  node.querySelectorAll("[data-edit-event]").forEach((button) => button.addEventListener("click", () => editEvent(button.dataset.editEvent)));
  node.querySelectorAll("[data-delete-event]").forEach((button) => button.addEventListener("click", () => softDeleteEvent(button.dataset.deleteEvent, button)));
  node.querySelectorAll("[data-show-participants]").forEach((button) => button.addEventListener("click", () => {
    document.querySelector("#registration-event-filter").value = button.dataset.showParticipants;
    renderRegistrations();
    document.querySelector("#registrations-admin-title").scrollIntoView({ behavior: "smooth" });
  }));
  const filter = document.querySelector("#registration-event-filter");
  const selected = filter.value;
  filter.innerHTML = `<option value="">All events</option>${events.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.eventName)}</option>`).join("")}`;
  filter.value = events.some((item) => item.id === selected) ? selected : "";
}

function renderRegistrations() {
  const node = document.querySelector("#registrations-table");
  const eventId = document.querySelector("#registration-event-filter").value;
  const term = document.querySelector("#registration-search").value.trim().toLowerCase();
  const matches = registrations.filter((item) => (!eventId || item.eventId === eventId)
    && [item.memberName, item.memberEmail, item.eventName].some((value) => String(value || "").toLowerCase().includes(term)));
  if (!matches.length) return setTableMessage(node, "No registrations match these filters.");
  node.innerHTML = `<table class="community-table"><thead><tr><th>Participant</th><th>Event</th><th>Registered</th><th>Membership ID</th><th>Status</th></tr></thead><tbody>${matches.map((item) => `<tr>
    <td>${escapeHtml(item.memberName)}<br>${escapeHtml(item.memberEmail)}</td><td>${escapeHtml(item.eventName)}</td><td>${escapeHtml(formatDate(item.registeredAt))}</td><td>${escapeHtml(item.membershipId)}</td><td>${escapeHtml(item.registrationStatus)}</td>
  </tr>`).join("")}</tbody></table>`;
}

function editEvent(eventId) {
  const item = events.find((event) => event.id === eventId);
  if (!item) return;
  const values = {
    eventId: item.id,
    eventName: item.eventName,
    location: item.location,
    eventDate: item.eventDate,
    eventTime: item.eventTime,
    capacity: item.capacity ?? "",
    status: item.status === "deleted" ? "draft" : item.status,
    description: item.description
  };
  Object.entries(values).forEach(([key, value]) => { eventForm.elements[key].value = value; });
  eventForm.scrollIntoView({ behavior: "smooth" });
}

function clearEventForm() {
  eventForm.reset();
  eventForm.elements.eventId.value = "";
  setMessage(eventFormStatus, "");
}

async function saveEvent(event) {
  event.preventDefault();
  const submit = eventForm.querySelector('button[type="submit"]');
  const values = new FormData(eventForm);
  const eventId = String(values.get("eventId") || "");
  const eventName = String(values.get("eventName") || "").trim();
  const locationName = String(values.get("location") || "").trim();
  const eventDate = String(values.get("eventDate") || "");
  const eventTime = String(values.get("eventTime") || "");
  const description = String(values.get("description") || "").trim();
  const statusValue = String(values.get("status"));
  const capacityValue = String(values.get("capacity") || "");
  const image = values.get("image");
  const existing = events.find((item) => item.id === eventId);
  const capacity = capacityValue ? Number(capacityValue) : null;
  const eventDateTime = new Date(`${eventDate}T${eventTime}`);

  if (!Number.isFinite(eventDateTime.getTime()) || (capacity !== null && (!Number.isInteger(capacity) || capacity < 1))) {
    setMessage(eventFormStatus, "Enter a valid event date, time, and positive whole-number capacity.", "error");
    return;
  }
  if (statusValue === "published" && eventDateTime.getTime() <= Date.now()) {
    setMessage(eventFormStatus, "A published event must be scheduled for a future date and time.", "error");
    return;
  }
  if (existing && capacity !== null && capacity < existing.registrationCount) {
    setMessage(eventFormStatus, "Capacity cannot be lower than the current number of registrations.", "error");
    return;
  }
  if (image instanceof File && image.size > 5 * 1024 * 1024) {
    setMessage(eventFormStatus, "The event image must be smaller than 5 MB.", "error");
    return;
  }
  if (image instanceof File && image.size && !["image/jpeg", "image/png", "image/webp"].includes(image.type)) {
    setMessage(eventFormStatus, "Choose a JPEG, PNG, or WebP image.", "error");
    return;
  }

  submit.disabled = true;
  setMessage(eventFormStatus, "Saving event…");
  let eventRef;
  try {
    eventRef = eventId ? doc(db, "events", eventId) : doc(collection(db, "events"));
    let imageUrl = existing?.imageUrl || "";
    if (image instanceof File && image.size) {
      if (!storage) throw new Error("Firebase Storage is not configured.");
      const safeName = image.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const imageRef = ref(storage, `event-images/${eventRef.id}/${Date.now()}-${safeName}`);
      await uploadBytes(imageRef, image, { contentType: image.type });
      imageUrl = await getDownloadURL(imageRef);
    }

    const eventData = {
      eventName,
      description,
      imageUrl,
      eventDate,
      eventTime,
      eventDateTime: Timestamp.fromDate(eventDateTime),
      location: locationName,
      capacity,
      registrationCount: existing?.registrationCount || 0,
      status: statusValue,
      createdAt: existing?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    if (existing) await updateDoc(eventRef, eventData);
    else await setDoc(eventRef, eventData);
    clearEventForm();
    setMessage(eventFormStatus, "Event saved.", "success");
    await loadAdminData();
  } catch (error) {
    setMessage(eventFormStatus, authErrorMessage(error), "error");
  } finally {
    submit.disabled = false;
  }
}

async function softDeleteEvent(eventId, button) {
  if (!window.confirm("Remove this event from the public listings? Registration history will be kept.")) return;
  button.disabled = true;
  try {
    await updateDoc(doc(db, "events", eventId), { status: "deleted", updatedAt: serverTimestamp() });
    setMessage(status, "Event removed from public listings; its history was retained.", "success");
    await loadAdminData();
  } catch (error) {
    setMessage(status, authErrorMessage(error), "error");
    button.disabled = false;
  }
}

function registrationCsvRows() {
  const eventId = document.querySelector("#registration-event-filter").value;
  const term = document.querySelector("#registration-search").value.trim().toLowerCase();
  return registrations.filter((item) => (!eventId || item.eventId === eventId)
    && [item.memberName, item.memberEmail, item.eventName].some((value) => String(value || "").toLowerCase().includes(term)));
}

document.querySelector("#member-search")?.addEventListener("input", renderMembers);
document.querySelector("#registration-search")?.addEventListener("input", renderRegistrations);
document.querySelector("#registration-event-filter")?.addEventListener("change", renderRegistrations);
eventForm?.addEventListener("submit", saveEvent);
document.querySelector("#clear-event-form")?.addEventListener("click", clearEventForm);
document.querySelector("#export-members")?.addEventListener("click", () => {
  downloadCsv("community-members.csv", [
    ["Full name", "Email", "Phone", "Membership ID", "Status", "Joined"],
    ...users.map((user) => [user.fullName, user.email, user.phone, user.membershipId, user.membershipStatus, formatDate(user.createdAt)])
  ]);
});
document.querySelector("#export-registrations")?.addEventListener("click", () => {
  downloadCsv("event-registrations.csv", [
    ["Event", "Participant", "Email", "Membership ID", "Registered", "Status"],
    ...registrationCsvRows().map((item) => [item.eventName, item.memberName, item.memberEmail, item.membershipId, formatDate(item.registeredAt), item.registrationStatus])
  ]);
});
document.querySelector("#admin-logout")?.addEventListener("click", async () => {
  try {
    await signOut(auth);
    location.assign("login.html");
  } catch (error) {
    setMessage(status, authErrorMessage(error), "error");
  }
});
document.querySelector("#member-detail-close")?.addEventListener("click", () => document.querySelector("#member-detail").close());

if (!firebaseReady || !auth || !db) {
  setMessage(status, "Firebase is not configured. Add your project values before using administration.", "error");
} else {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      location.replace("login.html?next=admin.html");
      return;
    }
    try {
      const token = await getIdTokenResult(user, true);
      if (!user.emailVerified || token.claims.admin !== true) {
        setMessage(status, "Administrator access is required. This account does not have the trusted admin permission.", "error");
        return;
      }
      content.hidden = false;
      setMessage(status, "");
      await loadAdminData();
    } catch (error) {
      setMessage(status, authErrorMessage(error), "error");
    }
  });
}
