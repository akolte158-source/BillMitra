export default function ProtectedRoute({ authenticated, children }) {
  if (!authenticated) {
    window.history.replaceState({ authPage: "login" }, "", "/login");
    window.location.reload();
    return null;
  }
  return children;
}
