import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Scene from './Scene.jsx';
import { createGame } from './game.js';
import * as audio from './audio.js';
import { wordmarkSVG } from './wordmark.js';

const MARK = wordmarkSVG('THUMPER', 'glyph');

function Beats({ qs }) {
  const slots = Array.from({ length: 8 }, (_, i) => qs[qs.length - 8 + i]);
  return (
    <div className="beats" aria-hidden="true">
      {slots.map((q, i) => (
        <span key={i} className={q === undefined ? 'beat empty' : q < 0.35 ? 'beat miss' : 'beat'} style={q === undefined ? null : { '--q': q }} />
      ))}
    </div>
  );
}

export default function App() {
  const game = useMemo(() => createGame(), []);
  const s = useSyncExternalStore(game.subscribe, game.snapshot);
  const [muted, setMuted] = useState(false);
  const [shared, setShared] = useState(false);

  useEffect(() => {
    window.__game = game;
    const onKey = (e) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      if (e.target.closest?.('button')) return;
      e.preventDefault();
      if (e.repeat) return;
      audio.ensureAudio();
      if (game.phase === 'calling') game.tap();
      else if (game.phase === 'idle') game.plant(0, -14);
      else if (game.phase === 'done') game.reset();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game]);

  const share = async () => {
    const r = s.result;
    const text = `I called the worm in ${r.beats} beats with ${r.rhythm}% rhythm. Can you keep a steadier beat?`;
    try {
      await navigator.clipboard.writeText(text);
      setShared(true); setTimeout(() => setShared(false), 1800);
    } catch { /* clipboard refused */ }
  };

  let title = null, hint = null;
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  if (s.phase === 'idle') { title = 'Plant a thumper'; hint = `${touch ? 'Tap' : 'Click'} anywhere on the sand`; }
  else if (s.phase === 'calling' && s.beats === 0) { title = 'Now keep a steady beat'; hint = touch ? 'Tap the sand, again and again' : 'Tap space, or click the sand'; }
  else if (s.phase === 'calling') { title = s.offBeat ? 'Off the beat. It lost you' : 'Keep the rhythm'; hint = null; }
  else if (s.phase === 'swell') { title = 'Here it comes'; }

  return (
    <div className="app" data-phase={s.phase}>
      <Scene game={game} />
      <header className="top">
        <div className="brand">
          <span className="mark" dangerouslySetInnerHTML={{ __html: MARK }} />
          <span className="sub">Call the worm with a steady beat</span>
        </div>
        <button
          className="sound"
          onClick={() => { audio.ensureAudio(); audio.setMuted(!muted); setMuted(!muted); }}
          aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
        >
          {muted ? 'Sound off' : 'Sound on'}
        </button>
      </header>

      <div className={`hero ${s.phase === 'idle' ? 'show' : ''}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: MARK }} />
      <div className={`prompt ${title ? 'show' : ''}`} aria-live="polite">
        <div className={`title ${s.offBeat && s.phase === 'calling' ? 'warn' : ''}`}>{title}</div>
        {hint && <div className="hint">{hint}</div>}
      </div>

      <footer className={`hud ${s.phase === 'calling' && s.beats > 0 ? 'show' : ''}`}>
        <Beats qs={s.lastQ} />
        <div className="stat"><span className="k">Rhythm</span><span className="v">{s.rhythm ?? '—'}{s.rhythm != null && <small>%</small>}</span></div>
        <div className="stat"><span className="k">Worm</span><span className="v">{s.distance}<small> m</small></span></div>
      </footer>

      {s.phase === 'done' && s.result && (
        <div className="card" role="dialog" aria-label="Result">
          <div className="k">The worm answered</div>
          <div className="big">{s.result.beats} <span>beats</span></div>
          <div className="row">
            <div><span className="k">Rhythm</span><span className="v">{s.result.rhythm}%</span></div>
            <div><span className="k">Time</span><span className="v">{s.result.seconds.toFixed(1)} s</span></div>
          </div>
          <div className="actions">
            <button className="primary" onClick={() => game.reset()}>Plant again</button>
            <button onClick={share}>{shared ? 'Copied' : 'Copy score'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
