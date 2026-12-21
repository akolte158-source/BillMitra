export default function KPICard({ item }) {
  return (
    <article className={`stat ${item.color}`}>
      <span className="stat-icon">{item.icon}</span>
      <div><small>{item.label}</small><strong>{item.value}</strong></div>
      <span className="spark" aria-hidden="true">⌁</span>
    </article>
  );
}
