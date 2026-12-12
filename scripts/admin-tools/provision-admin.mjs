import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const [email, action = "grant"] = process.argv.slice(2);
const projectId = process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT;

if (!email || !["grant", "revoke"].includes(action)) {
  console.error("Usage: npm run provision-admin -- <verified-user-email> [grant|revoke]");
  process.exit(1);
}

if (!projectId) {
  console.error("Set FIREBASE_PROJECT_ID or GOOGLE_CLOUD_PROJECT before running this command.");
  process.exit(1);
}

const app = initializeApp({
  credential: applicationDefault(),
  projectId
});

try {
  const auth = getAuth(app);
  const user = await auth.getUserByEmail(email);
  if (!user.emailVerified) {
    throw new Error("Verify this user's email before granting administrator access.");
  }

  const claims = { ...(user.customClaims || {}) };
  if (action === "grant") {
    claims.admin = true;
  } else {
    delete claims.admin;
  }

  await auth.setCustomUserClaims(user.uid, claims);
  console.log(`Administrator access ${action === "grant" ? "granted to" : "revoked from"} ${email}.`);
  console.log("The user must sign out and back in before the updated permission takes effect.");
} catch (error) {
  console.error(`Could not ${action} administrator access: ${error.message}`);
  process.exitCode = 1;
} finally {
  await app.delete();
}
