// Made by Farbod Yekta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as E from '../web/engine.js';
const require = createRequire(import.meta.url);
const License = require('../web/license-core.js');

test('Hardy-Cross solution satisfies continuity and converges', () => {
  for (const pump of [true, false]) {
    const net = E.municipalNetwork(1, pump);
    const s = E.hardyCross(net);
    assert.ok(s.maxCorrection < 1e-7);
    for (const n of net.nodes) {
      let q = -n.demand;
      for (const p of net.pipes) { if (p.to === n.id) q += s.flows[p.id]; if (p.from === n.id) q -= s.flows[p.id]; }
      if (n.fixedHead === undefined) assert.ok(Math.abs(q) < 1e-6, n.id);
    }
  }
});
test('wave speeds ordered by pipe stiffness', () => {
  assert.ok(E.waveSpeed('steel', 0.3, 0.008) > E.waveSpeed('pvc', 0.3, 0.008));
  assert.ok(E.waveSpeed('pvc', 0.3, 0.008) > E.waveSpeed('hdpe', 0.3, 0.008));
});
test('slow valve closure reduces surge', () => {
  const base = { material: 'steel', D: 0.3, wall: 0.008, length: 800, velocity: 1.5 };
  const fast = E.surge({ ...base, closure: 0.5 });
  const slow = E.surge({ ...base, closure: 10 });
  assert.ok(fast.rapid && !slow.rapid && slow.rise < fast.rise);
});
test('license keys', () => {
  assert.ok(License.validate(License.buildKey('HNA', 'ABCDEFGH'), 'hydraulic-network-analyzer').ok);
  assert.equal(License.validate(License.buildKey('HCS', 'ABCDEFGH'), 'hydraulic-network-analyzer').ok, false);
});
