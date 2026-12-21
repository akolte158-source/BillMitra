export default function PermissionRoute({ allowed = true, children }) {
  if (!allowed) {
    return <section className="panel"><h1>Access denied</h1><p>You do not have permission to view this section.</p></section>;
  }
  return children;
}
