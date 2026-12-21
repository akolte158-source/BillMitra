import Sidebar from "./Sidebar.jsx";

export default function MobileDrawer(props) {
  if (!props.open) return null;
  return (
    <>
      <button className="mobile-nav-backdrop" aria-label="Close navigation menu" onClick={props.onClose} />
      <Sidebar {...props} />
    </>
  );
}
