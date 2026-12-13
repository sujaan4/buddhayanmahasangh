# Firebase and Netlify setup

The public website is still served as static files by Netlify. Firebase handles
email/password authentication, member profiles, event data, and event images.
The existing Python `server.py` remains available for local development; it is
not a Netlify API and is no longer the account or membership database.

## 1. Create and configure Firebase

1. Create a Firebase project and register a Web app.
2. Open **Authentication** and choose **Get started** if Firebase Authentication
   has not been initialized for this project. In **Sign-in method**, enable and
   save the **Email/Password** provider.
3. In **Authentication → Settings → Authorized domains**, add the exact
   `*.netlify.app` site domain and every custom domain used by the site. Add
   `localhost` for local HTTP development.
4. Create a **Cloud Firestore** database in production mode.
5. Create a **Cloud Storage** bucket if administrators will upload event
   images.
6. Copy the Firebase Web app configuration into `firebase-config.js`:
   - `apiKey`
   - `authDomain`
   - `projectId`
   - `storageBucket`
   - `messagingSenderId`
   - `appId`

These Web app values are public client identifiers, not administrator
credentials. Never put a Firebase service-account JSON file or private key in
the website. Firestore and Storage security rules—not secrecy of the Web
configuration—protect user data.

### Review and test the rules before deployment

The rules are in `firestore.rules` and are selected by `firebase.json`. They
use the collections and fields written by the website: `users/{uid}`,
`events/{eventId}`, and `eventRegistrations/{eventId}_{uid}`. Do not deploy
them until they have been reviewed and approved.

Use the Firebase Console **Rules Playground** to check individual cases:

- Unauthenticated users can list only published events and cannot read users
  or registrations.
- A signed-in member can read their own `users/{uid}` document, but not a
  different UID's document.
- A member can update profile fields, but changing `membershipId`,
  `membershipStatus`, `role`, or `email` is denied.
- A token with the trusted `admin: true` custom claim can list users and
  manage events; a regular member cannot.
- Registration creation requires a verified email, an active profile, a
  published future event, and a document ID of `{eventId}_{uid}`.
- A member can get only registration documents whose deterministic ID ends
  with their UID; listing registrations still requires a `userId == uid`
  query. This also lets the app check whether a registration document exists.

The Playground is useful for single-operation checks. Use the Firestore
Emulator with `@firebase/rules-unit-testing` for atomic registration and
cancellation tests, because both operations must update the registration and
event count in one transaction. To start only the emulator against a demo
project (not the production project), run from the repository root:

```text
firebase emulators:start --only firestore --project demo-buddhayan-community
```

After review and approval, deploy only the Firestore rules from the repository
root with:

```text
firebase deploy --only firestore:rules
```

No rules deployment is performed as part of this setup.

The existing registration form now creates Firebase email/password accounts,
sends email verification, and creates a free active membership profile in
`users/{uid}`. The `login.html`, `dashboard.html`, and `admin.html` routes
provide sign-in/reset, member profile and registration history, and trusted
admin tools. The public `events.html` route redirects to `news.html`, which is
labelled Events; Firebase event registration and admin code remain in the
project. Events are stored in
`events/{eventId}` and one registration per user and event in
`eventRegistrations/{eventId}_{uid}`. Membership IDs use `BM-{Firebase UID}`.
Passwords are never stored in Firestore.

The web app is deliberately not considered ready for live use until the
Firebase values are filled in and the Firestore and Storage rules below are
deployed. Test sign-up, verification email delivery, transaction capacity, and
admin claim permissions in the configured Firebase project before inviting
members.

## 2. Provision the first administrator

1. Register through the existing registration form and verify that account's
   email address.
2. Install the private provisioning tool dependencies:

   ```text
   cd scripts/admin-tools
   npm install
   ```

3. Provide trusted Google Application Default Credentials or set
   `GOOGLE_APPLICATION_CREDENTIALS` to a service-account JSON file stored
   **outside this repository**. Set `FIREBASE_PROJECT_ID` to your project ID.
   The provisioning identity needs permission to read Firebase Auth users and
   set custom claims.
4. Grant the claim:

   ```text
   npm run provision-admin -- admin@example.com
   ```

   To revoke it, add `revoke` after the email. The user must sign out and back
   in after either change. Only this trusted Admin SDK command can grant the
   `admin` custom claim; the website never exposes a self-service role change.

## 3. Deploy to Netlify

Connect the repository to Netlify. `netlify.toml` publishes the repository
root, so the existing `.html` routes remain unchanged. No Firebase Hosting or
SPA rewrite is used. Make sure `firebase-config.js` contains the Web app
values before deploying.

## Operational notes

- Firebase sends verification and password-reset emails using the templates
  configured in the Firebase Authentication console.
- Event registration requires a signed-in, email-verified member with an
  active membership. Firestore transactions update the registration record
  and event seat count together; deterministic registration IDs and the
  security rules prevent duplicate registrations and over-capacity bookings.
- Removing an event from the admin interface marks it deleted rather than
  erasing its registration history.
- The previous Python endpoint stores records in a local Excel workbook and
  can send optional SMTP/WhatsApp notifications. Netlify does not run that
  endpoint; Firebase is the persistent registration store for the deployed
  platform.
- Firebase project values, authorized domains, deployed rules, and email
  delivery cannot be verified until a real Firebase project is configured.
