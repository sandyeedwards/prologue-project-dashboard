export default function Loading() {
  return (
    <main
      className="shell shell--wide app-state app-state--loading"
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="app-state__heading">
        <span className="app-state__pulse" />
        <div>
          <strong>Loading…</strong>
          <span>Getting the latest figures. Large reports can take a few seconds.</span>
        </div>
      </div>
      <div className="app-state__skeleton-grid" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="app-state__skeleton-panel" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
    </main>
  );
}
