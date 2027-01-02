import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react';
import './TradeInPreview.css';

const Viewer = lazy(() => import('./TradeInViewer'));
const views = { Front: -0.14, Side: -1.24, Back: Math.PI + 0.15 };

class ViewerBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function drawSurface(image, cracked, scratches, battery, rear) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 768;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  if (battery) {
    ctx.fillStyle = '#ffbe61';
    ctx.fillRect(211, 268, 88, 43);
    ctx.fillRect(300, 279, 7, 21);
    ctx.fillStyle = '#101420';
    ctx.fillRect(216, 273, 78, 33);
    ctx.fillStyle = '#ffbe61';
    ctx.fillRect(221, 278, 23, 23);
    ctx.textAlign = 'center';
    ctx.font = 'bold 66px sans-serif';
    ctx.fillText('< 80%', 256, 391);
    ctx.fillStyle = '#fff';
    ctx.font = '32px sans-serif';
    ctx.fillText('Battery health', 256, 441);
  }
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(81, 23, 350, 722, 50);
  ctx.clip();
  if (scratches) {
    ctx.fillStyle = '#e1f3ffbf';
    ctx.fill(new Path2D('M105 276L260 152L159 238Z M124 290L202 222L197 231Z M180 285L273 196L200 270Z M232 645L389 505L324 568Z M262 641L386 537L324 592Z'));
  }
  if (cracked) {
    if (rear) { ctx.translate(512,768); ctx.rotate(Math.PI); }
    const cracks = new Path2D('M130 0L174 99 202 110 224 163 330 213 299 278 304 320 262 385 247 498 124 650 113 768 M330 213L352 133 338 93 382 0 M330 213L410 177 463 118 M330 213L389 264 402 313 467 358 M330 213L349 316 393 394 391 481 462 622 M330 213L241 237 200 284 118 291 56 361 M330 213L285 120 278 45 M284 191L311 174 342 179 364 198 357 235 335 249 315 245 291 223Z M306 202L318 188 343 207 344 225 326 234 311 218Z M349 316L376 300 396 295 M200 284L198 360 168 443 M299 278L242 314 187 409');
    ctx.strokeStyle = '#080f1b';
    ctx.lineWidth = 4;
    ctx.stroke(cracks);
    ctx.strokeStyle = '#ecf8ff';
    ctx.lineWidth = 2.2;
    ctx.stroke(cracks);
  }
  ctx.restore();
  return canvas;
}

function StaticPhone({ surfaces, angle, dents }) {
  const canvas = useRef(null);
  useEffect(() => {
    const ctx = canvas.current.getContext('2d');
    ctx.clearRect(0, 0, 512, 768);
    if (Math.abs(Math.cos(angle)) > .5) {
      ctx.drawImage(surfaces[Math.cos(angle) < 0 ? 1 : 0], 0, 0);
      return;
    }
    const metal = ctx.createLinearGradient(231, 0, 281, 0);
    ['#252435', '#ede5ff', '#90899c', '#403a49'].forEach((color, i) => metal.addColorStop(i / 3, color));
    ctx.fillStyle = metal;
    ctx.beginPath();
    ctx.roundRect(231, 12, 50, 744, 16);
    ctx.fill();
    ctx.fillStyle = '#434055';
    ctx.fillRect(247, 195, 14, 76);
    for (const y of [500, 618].slice(0, dents)) {
      const dent = ctx.createRadialGradient(252, y, 0, 256, y, 24);
      dent.addColorStop(0, '#282130');
      dent.addColorStop(.75, '#dfdaec');
      dent.addColorStop(1, 'transparent');
      ctx.fillStyle = dent;
      ctx.fillRect(231, y - 25, 50, 50);
    }
  }, [surfaces, angle, dents]);
  return <canvas ref={canvas} width="512" height="768" />;
}

function AccessorySigns({ selected = [] }) {
  return <div className="condition-accessories" role="status" aria-label="Accessories">
    {['Box', 'Charger'].map(label => {
      const key = label.toLowerCase();
      const missing = selected.includes('missing-' + key);
      if (!missing && !selected.includes('has-' + key)) return null;
      const description = label + (missing ? ' missing' : ' present');
      return <span key={key} title={description} className={missing ? 'is-missing' : 'is-present'}>
        <svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor"
          strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">
          {key === 'box'
            ? <path d="M6 11 16 6 26 11V22L16 27 6 22ZM6 11 16 16 26 11M16 16V27M11 8.5 21 13.5V18" />
            : <path d="M12 11V5M20 11V5M8 11H24V21Q24 24 21 24H11Q8 24 8 21ZM16 24V28M17 14 14 18H18L15 21" />}
          {missing && <g stroke="#ff8896" strokeWidth="2.4">
            <circle cx="16" cy="16" r="14.5" />
            <path d="M6 6 26 26" />
          </g>}
        </svg>
        <span className="sr-only">{description}</span>
      </span>;
    })}
  </div>;
}

export default function TradeInPreview({ answers }) {
  const screen = answers['screen-condition'] || [];
  const body = answers['body-condition'] || [];
  const cracked = screen.includes('glass-broken') || screen.includes('cracked');
  const scratches = screen.includes('scratches');
  const touch = screen.includes('touch-issues');
  const rear = body.includes('back-cracked');
  const dents = body.includes('major-dents') ? 2 : body.includes('minor-dents') ? 1 : 0;
  const battery = answers['functional-issues'] === 'battery-low';
  const [angle, setAngle] = useState(views.Front);
  const [images, setImages] = useState(null);
  const [surfaces, setSurfaces] = useState(null);
  const [lost, setLost] = useState(false);
  const drag = useRef(null);
  const previous = useRef({});
  useEffect(() => {
    const images = ['front', 'rear'].map(side => {
      const image = new Image();
      image.src = '/phoneify-hero/' + side + '-frame-1.png';
      return image;
    });
    let active = true;
    Promise.all(images.map(image => image.decode())).then(() => {
      if (active) setImages(images);
    }).catch(() => { if (active) setLost(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const last = previous.current;
    if (touch && !last.touch) setAngle(views.Front);
    else if (!dents && !rear && !battery && !cracked && !scratches && !touch) setAngle(views.Front);
    else if (rear && !last.rear) setAngle(views.Back);
    else if (battery !== last.battery || cracked !== last.cracked || scratches !== last.scratches) setAngle(views.Front);
    else if (rear !== last.rear) setAngle(views.Back);
    else if (dents !== last.dents) setAngle(dents ? views.Side : views.Front);
    previous.current = { battery, cracked, scratches, rear, dents, touch };
  }, [cracked, scratches, battery, rear, dents, touch]);

  useEffect(() => {
    if (!images) return;
    setSurfaces([
      drawSurface(images[0], cracked, scratches, battery, false),
      drawSurface(images[1], rear, false, false, true),
    ]);
  }, [images, cracked, scratches, battery, rear]);

  const labels = [touch && 'Touch not responding', cracked && 'Cracked screen', scratches && 'Scratches', rear && 'Cracked back',
    dents === 2 ? 'Heavy dents' : dents === 1 && 'Minor dents', battery && 'Battery health below 80%'].filter(Boolean);
  const fallback = surfaces ? <StaticPhone surfaces={surfaces} angle={angle} dents={dents} /> :
    <img src="/phoneify-hero/front-frame-1.png" alt="" />;
  return <aside className="condition-preview" aria-label="Illustrative condition preview">
    <div className="condition-stage" aria-hidden="true"
      onPointerDown={e => {
        drag.current = { x: e.clientX, angle };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        if (drag.current) setAngle(drag.current.angle + (e.clientX - drag.current.x) * .019);
      }}
      onLostPointerCapture={() => { drag.current = null; }}>
      <ViewerBoundary fallback={fallback}>
        <Suspense fallback={fallback}>
          {surfaces && !lost ? <Viewer surfaces={surfaces} angle={angle} dents={dents} onLost={() => setLost(true)} /> : fallback}
        </Suspense>
      </ViewerBoundary>
      {touch && Math.cos(angle) > .86 && (
        <svg className="condition-touch" viewBox="0 0 64 64" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="19" cy="16" r="13" fill="#421e29" stroke="#fda4af" strokeWidth="2" />
          <path d="m15 12 8 8m0-8-8 8" stroke="#fecdd3" strokeWidth="3" />
          <g className="condition-finger">
            <path d="M27 45 15 34q-5-5 1-8 3-1 7 2l6 4-9-13q-3-6 3-7 3 0 5 3l8 11q1-6 8-3 4-4 9 1l5 7q5 8 0 16l-12 10q-6 2-19-12Z"
              fill="#ecfdf5" stroke="#102331" strokeWidth="2.3" />
            <path d="m36 26 4 6m4-9 4 6" stroke="#467164" strokeWidth="2" />
          </g>
        </svg>
      )}
    </div>
    <div className="condition-info">
      <h4>Condition preview</h4>
      <p>Illustrative iPhone · One model for all trade-ins</p>
      <div className="condition-views">
        {Object.entries(views).map(([label, rotation]) =>
          <button key={label} type="button" onClick={() => setAngle(rotation)}
            aria-pressed={Math.cos(angle - rotation) > .96}>{label}</button>)}
      </div>
      <AccessorySigns selected={answers.accessories} />
      <p aria-live="polite">{labels.join(' · ') || (!answers.accessories?.length && 'Select damage to see it here')}</p>
    </div>
  </aside>;
}
