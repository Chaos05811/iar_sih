import { Navigate, Route, Routes } from "react-router-dom";
import AdminPanel from "./pages/AdminPanel.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/admin" element={<AdminPanel />} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
