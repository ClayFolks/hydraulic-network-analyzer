// Made by Farbod Yekta.
// Hydraulic Pipe Network & Water-Hammer Analyzer - interactive studio.
import { G, MATERIALS, hardyCross, municipalNetwork, pipeResistance, surge, surgeProfile } from './engine.js';
const $ = (id) => document.getElementById(id);
const val = (id) => parseFloat($(id).value);
const pro = ClayFolksPro.init({ app: 'hydraulic-network-analyzer', mount: '#pro-slot', freeLabel: 'Free Preview', onChange: () => applyGating() });
const isPro = () => !!pro.isUnlocked();
const state = {
    demand: 1, pumpOn: true, pumpHead: 18, rough: 0.00026, resHead: 62,
    heat: 'pressure',
    net: null, sol: null,
    surge: { material: 'steel', D: 0.3, wall: 0.008, length: 800, velocity: 1.5, closure: 0.5 },
    staticHead: 45,
    time: 0,
};
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2200); }
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
function prep(c, cssHeight) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = c.clientWidth || 600, h = cssHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
    }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
}
function lerp(a, b, t) { return a.map((v, i) => Math.round(v + (b[i] - v) * t)); }
function heatColor(t) {
    t = Math.max(0, Math.min(1, t));
    const stops = [[44, 90, 190], [40, 170, 210], [70, 200, 150], [230, 200, 80], [230, 90, 70]];
    const x = t * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x));
    const c = lerp(stops[i], stops[i + 1], x - i);
    return 'rgb(' + c.join(',') + ')';
}
function recompute() {
    const net = municipalNetwork(state.demand, state.pumpOn);
    net.pipes.forEach((p) => { p.roughness = state.rough; if (p.pump)
        p.pump.shutoffHead = state.pumpHead; });
    net.nodes[0].fixedHead = state.resHead;
    state.net = net;
    state.sol = hardyCross(net);
    readouts();
    tables();
}
function readouts() {
    const s = state.sol, n = state.net;
    $('r-iter').textContent = String(s.iterations);
    $('r-demand').textContent = (n.nodes.reduce((a, x) => a + x.demand, 0) * 1000).toFixed(1) + ' L/s';
    const ps = n.nodes.filter((x) => x.id !== 'R').map((x) => s.pressures[x.id]);
    const minP = Math.min(...ps);
    const mp = $('r-minp');
    mp.textContent = minP.toFixed(1) + ' m';
    mp.className = minP >= 20 ? 'ok' : minP >= 14 ? 'warn' : 'bad';
    $('r-maxv').textContent = Math.max(...Object.values(s.velocities)).toFixed(2) + ' m/s';
    const p1 = n.pipes.find((p) => p.id === 'P1');
    $('r-pumpq').textContent = state.pumpOn ? (s.flows.P1 * 1000).toFixed(1) + ' L/s' : 'pump off';
    $('r-pumph').textContent = state.pumpOn && p1.pump ? (p1.pump.shutoffHead - p1.pump.a * Math.max(0, s.flows.P1) ** 2).toFixed(1) + ' m' : '—';
}
function tables() {
    const s = state.sol, n = state.net;
    $('pipes').querySelector('tbody').innerHTML = n.pipes.map((p) => {
        const r = pipeResistance(p, s.flows[p.id]);
        return '<tr><td>' + p.id + ' (' + p.from + '–' + p.to + ')' + (p.pump ? ' · pump' : '') + '</td><td>' + (s.flows[p.id] * 1000).toFixed(1) + '</td><td>' + s.velocities[p.id].toFixed(2) + '</td><td>' + r.Re.toExponential(2) + '</td><td>' + r.f.toFixed(4) + '</td><td>' + s.headloss[p.id].toFixed(3) + '</td></tr>';
    }).join('');
    $('nodes').querySelector('tbody').innerHTML = n.nodes.map((x) => '<tr><td>' + x.label + '</td><td>' + x.elevation.toFixed(0) + '</td><td>' + (x.demand * 1000).toFixed(1) + '</td><td>' + s.pressures[x.id].toFixed(1) + '</td></tr>').join('');
}
let dash = 0;
function drawNetwork() {
    const c = $('network');
    const hgt = Math.max(380, Math.min(540, c.clientWidth * 0.55));
    c.style.height = hgt + 'px';
    const { ctx, w, h } = prep(c, hgt);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#07121d');
    g.addColorStop(1, '#04080d');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(90,160,220,0.06)';
    for (let x = 0; x < w; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
    }
    for (let y = 0; y < h; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
    }
    const n = state.net, s = state.sol;
    const X = (x) => 30 + x * (w - 60), Y = (y) => 24 + y * (h - 60);
    const node = (id) => n.nodes.find((q) => q.id === id);
    const pressures = n.nodes.map((q) => s.pressures[q.id]);
    const pMin = Math.min(...pressures), pMax = Math.max(...pressures);
    const vMax = Math.max(...Object.values(s.velocities));
    for (const p of n.pipes) {
        const a = node(p.from), b = node(p.to);
        const q = s.flows[p.id];
        const from = q >= 0 ? a : b, to = q >= 0 ? b : a;
        let col;
        if (state.heat === 'pressure')
            col = heatColor(((s.pressures[a.id] + s.pressures[b.id]) / 2 - pMin) / Math.max(pMax - pMin, 1e-6));
        else
            col = heatColor(s.velocities[p.id] / vMax);
        ctx.strokeStyle = col;
        ctx.lineWidth = 3 + p.diameter * 14;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(X(a.x), Y(a.y));
        ctx.lineTo(X(b.x), Y(b.y));
        ctx.stroke();
        // animated flow dashes
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 14]);
        ctx.lineDashOffset = -dash * (0.4 + Math.min(2, Math.abs(q) * 12));
        ctx.beginPath();
        ctx.moveTo(X(from.x), Y(from.y));
        ctx.lineTo(X(to.x), Y(to.y));
        ctx.stroke();
        ctx.restore();
        const mx = (X(a.x) + X(b.x)) / 2, my = (Y(a.y) + Y(b.y)) / 2;
        ctx.font = '11px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        const label = p.id + ' · ' + (Math.abs(q) * 1000).toFixed(1) + ' L/s';
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(4,8,13,0.8)';
        ctx.fillRect(mx - tw / 2 - 4, my - 16, tw + 8, 15);
        ctx.fillStyle = '#d6e6f5';
        ctx.fillText(label, mx, my - 5);
        if (p.pump) {
            const px = X(a.x) + (X(b.x) - X(a.x)) * 0.35, py = Y(a.y) + (Y(b.y) - Y(a.y)) * 0.35;
            ctx.fillStyle = '#0b1a28';
            ctx.strokeStyle = '#f0d28a';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(px, py, 13, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#f0d28a';
            ctx.beginPath();
            ctx.moveTo(px - 5, py - 7);
            ctx.lineTo(px + 8, py);
            ctx.lineTo(px - 5, py + 7);
            ctx.closePath();
            ctx.fill();
        }
    }
    for (const q of n.nodes) {
        const x = X(q.x), y = Y(q.y);
        if (q.id === 'R') {
            ctx.fillStyle = 'rgba(74,168,224,0.35)';
            ctx.strokeStyle = '#a3d8f7';
            ctx.lineWidth = 2;
            ctx.fillRect(x - 26, y - 22, 52, 44);
            ctx.strokeRect(x - 26, y - 22, 52, 44);
            ctx.fillStyle = '#e4f3fc';
            ctx.font = '11px Inter, system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Reservoir', x, y - 2);
            ctx.fillText(state.resHead.toFixed(0) + ' m', x, y + 12);
            continue;
        }
        ctx.fillStyle = heatColor((s.pressures[q.id] - pMin) / Math.max(pMax - pMin, 1e-6));
        ctx.strokeStyle = '#e6f1fa';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, q.id === 'T' ? 18 : 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#06101a';
        ctx.font = '600 12px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(q.label, x, y + 4);
        ctx.fillStyle = '#cfe2f2';
        ctx.font = '11px Inter, system-ui, sans-serif';
        ctx.fillText(s.pressures[q.id].toFixed(1) + ' m', x, y + 30);
    }
    // legend
    const lx = w - 190, ly = h - 22;
    for (let i = 0; i < 120; i++) {
        ctx.fillStyle = heatColor(i / 119);
        ctx.fillRect(lx + i, ly, 1.2, 8);
    }
    ctx.fillStyle = '#8b9cb0';
    ctx.font = '10px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(state.heat === 'pressure' ? pMin.toFixed(0) + ' m' : '0', lx, ly - 4);
    ctx.textAlign = 'right';
    ctx.fillText(state.heat === 'pressure' ? pMax.toFixed(0) + ' m' : vMax.toFixed(2) + ' m/s', lx + 120, ly - 4);
}
function drawPump() {
    const c = $('pump');
    const { ctx, w, h } = prep(c, 250);
    ctx.fillStyle = '#050a10';
    ctx.fillRect(0, 0, w, h);
    const p1 = state.net.pipes.find((p) => p.id === 'P1');
    const box = { x: 42, y: 12, w: w - 56, h: h - 42 };
    const Hs = state.pumpHead, a = p1.pump ? p1.pump.a : 900;
    const qMax = Math.sqrt(Hs / a) * 1.05 || 0.2;
    ctx.strokeStyle = 'rgba(120,170,220,0.4)';
    ctx.strokeRect(box.x, box.y, box.w, box.h);
    ctx.font = '10px Inter, system-ui, sans-serif';
    for (let i = 0; i <= 4; i++) {
        const y = box.y + box.h - (i / 4) * box.h;
        ctx.strokeStyle = 'rgba(120,170,220,0.12)';
        ctx.beginPath();
        ctx.moveTo(box.x, y);
        ctx.lineTo(box.x + box.w, y);
        ctx.stroke();
        ctx.fillStyle = '#8b9cb0';
        ctx.textAlign = 'right';
        ctx.fillText(((Hs * i) / 4).toFixed(0), box.x - 5, y + 3);
        const x = box.x + (i / 4) * box.w;
        ctx.textAlign = 'center';
        ctx.fillText(((qMax * 1000 * i) / 4).toFixed(0), x, box.y + box.h + 13);
    }
    ctx.strokeStyle = '#f0d28a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
        const q = (qMax * i) / 60;
        const H = Math.max(0, Hs - a * q * q);
        const x = box.x + (q / qMax) * box.w, y = box.y + box.h - (H / Math.max(Hs, 1)) * box.h;
        if (i === 0)
            ctx.moveTo(x, y);
        else
            ctx.lineTo(x, y);
    }
    ctx.stroke();
    if (state.pumpOn) {
        const q = Math.max(0, state.sol.flows.P1);
        const H = Hs - a * q * q;
        const x = box.x + (q / qMax) * box.w, y = box.y + box.h - (Math.max(H, 0) / Math.max(Hs, 1)) * box.h;
        ctx.fillStyle = '#4aa8e0';
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#a3d8f7';
        ctx.textAlign = 'left';
        ctx.fillText('duty ' + (q * 1000).toFixed(1) + ' L/s', Math.min(x + 8, box.x + box.w - 80), y - 8);
    }
    else {
        ctx.fillStyle = '#8b9cb0';
        ctx.textAlign = 'center';
        ctx.fillText('Pump off', box.x + box.w / 2, box.y + 20);
    }
    ctx.fillStyle = '#8b9cb0';
    ctx.textAlign = 'center';
    ctx.fillText('Q (L/s) · head (m)', box.x + box.w / 2, h - 3);
}
function drawSurge() {
    const c = $('surge');
    const { ctx, w, h } = prep(c, 250);
    ctx.fillStyle = '#050a10';
    ctx.fillRect(0, 0, w, h);
    const s = state.surge;
    const r = surge(s);
    const x0 = 70, x1 = w - 50, yc = h / 2 + 10;
    const pipeH = 54;
    // reservoir
    ctx.fillStyle = 'rgba(74,168,224,0.3)';
    ctx.strokeStyle = '#a3d8f7';
    ctx.lineWidth = 2;
    ctx.fillRect(16, yc - 70, 54, 120);
    ctx.strokeRect(16, yc - 70, 54, 120);
    ctx.fillStyle = '#cfe2f2';
    ctx.font = '11px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Reservoir', 43, yc + 66);
    // pipe
    ctx.fillStyle = '#0d1b2a';
    ctx.fillRect(x0, yc - pipeH / 2, x1 - x0, pipeH);
    const prof = surgeProfile(s, state.time, 140);
    const maxRise = Math.max(r.joukowsky, 1);
    for (let i = 0; i < prof.length; i++) {
        const x = x0 + ((x1 - x0) * i) / (prof.length - 1);
        const t = prof[i] / maxRise;
        ctx.fillStyle = t >= 0 ? 'rgba(239, 107, 107, ' + Math.min(0.9, 0.15 + Math.abs(t) * 0.75) + ')' : 'rgba(74, 168, 224, ' + Math.min(0.9, 0.15 + Math.abs(t) * 0.75) + ')';
        ctx.fillRect(x, yc - pipeH / 2 + 2, (x1 - x0) / prof.length + 1, pipeH - 4);
    }
    ctx.strokeStyle = '#9fb8d0';
    ctx.lineWidth = 2;
    ctx.strokeRect(x0, yc - pipeH / 2, x1 - x0, pipeH);
    // valve
    const closed = Math.min(1, state.time / Math.max(s.closure, 1e-3));
    ctx.strokeStyle = '#f0d28a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x1 + 6, yc - 34);
    ctx.lineTo(x1 + 6, yc + 34);
    ctx.stroke();
    ctx.save();
    ctx.translate(x1 + 6, yc);
    ctx.rotate((closed * Math.PI) / 2);
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(0, 26);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#f0d28a';
    ctx.fillText('Valve ' + (closed * 100).toFixed(0) + '% closed', x1 - 20, yc + 52);
    ctx.fillStyle = '#cfe2f2';
    ctx.textAlign = 'left';
    ctx.fillText(MATERIALS[s.material].name + ' · L = ' + s.length + ' m · D = ' + (s.D * 1000).toFixed(0) + ' mm · t = ' + state.time.toFixed(2) + ' s', x0, 22);
    ctx.fillStyle = '#8b9cb0';
    ctx.fillText('red = pressure rise, blue = pressure drop', x0, h - 10);
    // time history
    const c2 = $('surge-time');
    const p2 = prep(c2, 200);
    p2.ctx.fillStyle = '#050a10';
    p2.ctx.fillRect(0, 0, p2.w, p2.h);
    const box = { x: 46, y: 10, w: p2.w - 60, h: p2.h - 38 };
    const T = (6 * s.length) / r.c + s.closure;
    const ymax = state.staticHead + r.joukowsky * 1.15, ymin = Math.max(0, state.staticHead - r.joukowsky * 1.15);
    p2.ctx.strokeStyle = 'rgba(120,170,220,0.4)';
    p2.ctx.strokeRect(box.x, box.y, box.w, box.h);
    p2.ctx.font = '10px Inter, system-ui, sans-serif';
    for (let i = 0; i <= 4; i++) {
        const v = ymin + ((ymax - ymin) * i) / 4;
        const y = box.y + box.h - ((v - ymin) / (ymax - ymin)) * box.h;
        p2.ctx.fillStyle = '#8b9cb0';
        p2.ctx.textAlign = 'right';
        p2.ctx.fillText(v.toFixed(0), box.x - 5, y + 3);
    }
    const headAt = (t) => {
        if (t <= 0)
            return state.staticHead;
        const prof2 = surgeProfile(s, t, 20);
        return state.staticHead + prof2[prof2.length - 1];
    };
    p2.ctx.strokeStyle = '#ef6b6b';
    p2.ctx.lineWidth = 1.8;
    p2.ctx.beginPath();
    for (let i = 0; i <= 400; i++) {
        const t = (T * i) / 400;
        const x = box.x + (t / T) * box.w;
        const y = box.y + box.h - ((headAt(t) - ymin) / (ymax - ymin)) * box.h;
        if (i === 0)
            p2.ctx.moveTo(x, y);
        else
            p2.ctx.lineTo(x, y);
    }
    p2.ctx.stroke();
    const cx = box.x + (Math.min(state.time, T) / T) * box.w;
    p2.ctx.strokeStyle = '#f0d28a';
    p2.ctx.beginPath();
    p2.ctx.moveTo(cx, box.y);
    p2.ctx.lineTo(cx, box.y + box.h);
    p2.ctx.stroke();
    p2.ctx.fillStyle = '#8b9cb0';
    p2.ctx.textAlign = 'center';
    p2.ctx.fillText('time (s)', box.x + box.w / 2, p2.h - 3);
    $('r-c').textContent = r.c.toFixed(0) + ' m/s';
    $('r-period').textContent = r.period.toFixed(2) + ' s';
    $('r-jouk').textContent = r.joukowsky.toFixed(1) + ' m';
    const sp = $('r-surge');
    sp.textContent = (state.staticHead + r.rise).toFixed(1) + ' m';
    sp.className = r.rise > state.staticHead ? 'bad' : 'warn';
    $('closure-note').textContent = r.rapid ? 'Rapid closure (t ≤ 2L/c): full Joukowsky rise of ' + r.rise.toFixed(1) + ' m.' : 'Slow closure: rise reduced to ' + r.rise.toFixed(1) + ' m (× ' + (r.period / s.closure).toFixed(2) + ').';
}
function drawAll() { drawNetwork(); drawPump(); drawSurge(); }
function applyGating() {
    const locked = !isPro();
    document.querySelectorAll('[data-pro]').forEach((el) => {
        el.classList.toggle('pro-locked', locked);
        el.querySelectorAll('button').forEach((c) => { if (!c.classList.contains('pro-unlock-inline'))
            c.disabled = locked; });
    });
    const mat = $('mat');
    [...mat.options].forEach((o) => { o.disabled = locked && (o.value === 'hdpe' || o.value === 'concrete'); });
    if (locked && (state.surge.material === 'hdpe' || state.surge.material === 'concrete')) {
        state.surge.material = 'steel';
        mat.value = 'steel';
    }
}
function report() {
    const s = state.sol, n = state.net, r = surge(state.surge);
    return { application: 'Hydraulic Pipe Network & Water-Hammer Analyzer', publisher: 'ClayFolks', generated: new Date().toISOString(), iterations: s.iterations, nodes: n.nodes.map((x) => ({ id: x.id, elevation: x.elevation, demand: x.demand, head: s.heads[x.id], pressure: s.pressures[x.id] })), pipes: n.pipes.map((p) => ({ id: p.id, from: p.from, to: p.to, length: p.length, diameter: p.diameter, flow: s.flows[p.id], velocity: s.velocities[p.id], headloss: s.headloss[p.id] })), surge: { ...state.surge, ...r } };
}
function init() {
    const mat = $('mat');
    mat.innerHTML = Object.entries(MATERIALS).map(([k, m]) => '<option value="' + k + '">' + m.name + ' · E = ' + (m.E / 1e9).toFixed(1) + ' GPa</option>').join('');
    mat.addEventListener('change', () => {
        if (!isPro() && (mat.value === 'hdpe' || mat.value === 'concrete') && !pro.requirePro(MATERIALS[mat.value].name + ' material model')) {
            mat.value = state.surge.material;
            return;
        }
        state.surge.material = mat.value;
        drawSurge();
    });
    const slider = (id, out, fn, fmt, net = true) => {
        $(id).addEventListener('input', () => { const v = val(id); fn(v); $(out).textContent = fmt(v); if (net)
            recompute(); drawAll(); });
    };
    slider('dem', 'dem-out', (v) => { state.demand = v; }, (v) => v.toFixed(2) + '×');
    slider('ph', 'ph-out', (v) => { state.pumpHead = v; }, (v) => v.toFixed(0));
    slider('rough', 'rough-out', (v) => { state.rough = v / 1000; }, (v) => v.toFixed(2));
    slider('res', 'res-out', (v) => { state.resHead = v; }, (v) => v.toFixed(0));
    $('pumpon').addEventListener('change', (e) => { state.pumpOn = e.target.checked; recompute(); drawAll(); });
    slider('sd', 'sd-out', (v) => { state.surge.D = v / 1000; }, (v) => v.toFixed(0), false);
    slider('sw', 'sw-out', (v) => { state.surge.wall = v / 1000; }, (v) => v.toFixed(1), false);
    slider('sl', 'sl-out', (v) => { state.surge.length = v; state.time = 0; }, (v) => v.toFixed(0), false);
    slider('sv', 'sv-out', (v) => { state.surge.velocity = v; }, (v) => v.toFixed(2), false);
    slider('st', 'st-out', (v) => { state.surge.closure = v; }, (v) => v.toFixed(2), false);
    slider('sh', 'sh-out', (v) => { state.staticHead = v; }, (v) => v.toFixed(0), false);
    document.querySelectorAll('#heat button').forEach((b) => b.addEventListener('click', () => {
        state.heat = b.dataset.heat;
        document.querySelectorAll('#heat button').forEach((x) => x.classList.toggle('active', x === b));
    }));
    $('export-json').addEventListener('click', () => { if (!pro.requirePro('JSON hydraulic report'))
        return; download(new Blob([JSON.stringify(report(), null, 2)], { type: 'application/json' }), 'hydraulic-report.json'); toast('JSON report exported'); });
    $('export-csv').addEventListener('click', () => {
        if (!pro.requirePro('CSV hydraulic report'))
            return;
        const r = report();
        const rows = ['type,id,value1,value2,value3'];
        r.nodes.forEach((x) => rows.push('node,' + x.id + ',' + x.head + ',' + x.pressure + ',' + x.demand));
        r.pipes.forEach((p) => rows.push('pipe,' + p.id + ',' + p.flow + ',' + p.velocity + ',' + p.headloss));
        rows.push('surge,wave_speed,' + r.surge.c, 'surge,rise_m,' + r.surge.rise);
        download(new Blob([rows.join('\n')], { type: 'text/csv' }), 'hydraulic-report.csv');
        toast('CSV report exported');
    });
    document.querySelectorAll('.pro-unlock-inline').forEach((b) => b.addEventListener('click', () => pro.open()));
    applyGating();
    recompute();
    let last = performance.now();
    const loop = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        dash += dt * 30;
        state.time += dt * 0.6;
        const r = surge(state.surge);
        const cycle = (6 * state.surge.length) / r.c + state.surge.closure;
        if (state.time > cycle)
            state.time = 0;
        drawNetwork();
        drawSurge();
        drawPump();
        requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    window.addEventListener('resize', drawAll);
    if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
        navigator.serviceWorker.register('sw.js').catch(() => undefined);
}
init();
void G;
