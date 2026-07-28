import type { UserDoc } from "./models.js";

declare global {
  namespace Express {
    interface Request {
      auth?: {
        firebaseUid: string;
        email?: string;
      };
      currentUser?: UserDoc;
    }
  }
}

export {};
