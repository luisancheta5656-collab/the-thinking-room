export default function Loading() {
  return (
    <main className="loading-screen" role="status" aria-live="polite" aria-label="The Thinking Room is loading">
      <section className="loading-panel" aria-labelledby="loading-title">
        <div className="loading-status">
          <span className="loading-status-light" />
          ARCADE SYSTEM STARTUP
          <span className="loading-status-code">TR-08</span>
        </div>

        <div className="loading-brand">
          <span className="loading-brand-mark" aria-hidden="true">TR</span>
          <h1 id="loading-title">THE THINKING<br />ROOM<span>.</span></h1>
        </div>

        <div className="loading-board" aria-hidden="true">
          {Array.from({ length: 16 }, (_, index) => (
            <span className={`loading-tile ${index === 5 || index === 10 ? "is-lit" : ""}`} key={index} />
          ))}
        </div>

        <p className="loading-message">LOADING GAME</p>
        <div className="loading-progress" aria-hidden="true">
          <span />
        </div>
        <p className="loading-hint">PREPARING YOUR BOARD <span>PLEASE WAIT</span></p>
      </section>
    </main>
  );
}
