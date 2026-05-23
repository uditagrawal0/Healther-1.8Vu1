// consult-app.jsx — composes sidebar + patient header + three columns + bottom bar.

function App() {
  return (
    <div data-screen-label="OPD · Consult — Suman Devi" style={{
      display:'flex', height:'100vh', background:T.canvas, color:T.pText, fontFamily:T.font,
    }}>
      <Sidebar/>

      <main style={{ flex:1, display:'flex', flexDirection:'column', minWidth:0, overflow:'hidden' }}>
        <PatientHeader/>

        {/* Three columns */}
        <div style={{
          flex:1, minHeight:0, padding:'16px 20px',
          display:'grid',
          gridTemplateColumns:'minmax(360px, 1fr) minmax(360px, 1fr) minmax(360px, 1fr)',
          gap:14,
        }}>
          <IntakeColumn/>
          <LiveColumn/>
          <DraftColumn/>
        </div>

        <BottomBar/>
      </main>
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('app')).render(<App />);
