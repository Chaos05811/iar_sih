import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "./lib/firebase.js";
import { api } from "./lib/api.js";
import AdminLogin from "./pages/AdminLogin.jsx";
import AdminPanel from "./pages/AdminPanel.jsx";

function AccessDenied({ email, message, onSignOut }) {
  return (
    <div className="ap-login-shell">
      <div className="ap-login-card">
        <span className="ap-login-eyebrow">// Restricted</span>
        <h1>Access denied</h1>
        <p className="ap-login-copy">
          {message ||
            `${email || "This account"} is signed in but is not an ADMIN in Firestore.`}
        </p>
        <button type="button" className="ap-login-btn" onClick={onSignOut}>
          Sign out
        </button>
      </div>
    </div>
  );
}

function AuthGate({ children }) {
  const [boot, setBoot] = useState(true);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [adminUser, setAdminUser] = useState(null);
  const [denied, setDenied] = useState("");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setDenied("");
      setAdminUser(null);

      if (!user) {
        setBoot(false);
        return;
      }

      try {
        const me = await api.getMe();
        if (me?.role !== "ADMIN") {
          setDenied("Only accounts with role ADMIN can use this console.");
          setBoot(false);
          return;
        }
        setAdminUser(me);
      } catch (err) {
        if (err?.status === 401) {
          setDenied(
            "No Firestore profile found for this email (doc id must match the login email, e.g. admin@iar.ac.in)."
          );
        } else if (err?.status === 403) {
          setDenied(err.message || "Forbidden.");
        } else {
          setDenied(err?.message || "Could not verify admin access.");
        }
      } finally {
        setBoot(false);
      }
    });
    return unsub;
  }, []);

  async function handleSignOut() {
    await signOut(auth);
    setAdminUser(null);
    setDenied("");
  }

  if (boot) {
    return (
      <div className="ap-login-shell">
        <div className="ap-login-card">
          <p className="ap-login-copy">Checking session…</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <AdminLogin onSignedIn={() => setBoot(true)} />;
  }

  if (denied || !adminUser) {
    return (
      <AccessDenied
        email={firebaseUser.email}
        message={denied}
        onSignOut={handleSignOut}
      />
    );
  }

  return typeof children === "function" ? children({ adminUser, onSignOut: handleSignOut }) : children;
}

export default function App() {
  return (
    <AuthGate>
      {({ adminUser, onSignOut }) => (
        <Routes>
          <Route
            path="/admin"
            element={<AdminPanel adminUser={adminUser} onSignOut={onSignOut} />}
          />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      )}
    </AuthGate>
  );
}
