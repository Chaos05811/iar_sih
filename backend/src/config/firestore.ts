import { getFirebaseAdmin } from "./firebase.js";

export const firestore = getFirebaseAdmin().firestore();
