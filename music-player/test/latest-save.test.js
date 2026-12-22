import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latestOnly } from '../public/latest-save.js';

const deferred = () => { let resolve, reject; const p = new Promise((a, b) => { resolve = a; reject = b; }); return { p, resolve, reject }; };

test('latestOnly: 저장 중에 들어온 값은 마지막 것만, 앞 요청이 끝난 뒤에 보낸다', async () => {
  const sent = [];
  const gates = [];
  const push = latestOnly((v) => { sent.push(v); const d = deferred(); gates.push(d); return d.p; }, () => {});
  const done = push(1);
  push(2); push(3); push(4);
  assert.deepEqual(sent, [1], '첫 요청이 끝나기 전에는 하나만 나감');
  gates[0].resolve();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(sent, [1, 4], '중간 값(2, 3)은 건너뛰고 마지막 값만');
  gates[1].resolve();
  await done;
  push(5);
  assert.deepEqual(sent, [1, 4, 5], '다 끝난 뒤에는 바로 보냄');
});

test('latestOnly: 실패하면 기다리던 값은 버리고 onError를 한 번 부른다', async () => {
  const sent = [];
  const errors = [];
  const gate = deferred();
  const push = latestOnly((v) => { sent.push(v); return v === 1 ? gate.p : Promise.resolve(); }, (e) => errors.push(e.message));
  const done = push(1);
  push(2);
  gate.reject(new Error('저장 실패'));
  await done;
  assert.deepEqual(sent, [1]);
  assert.deepEqual(errors, ['저장 실패']);
  await push(3);
  assert.deepEqual(sent, [1, 3], '실패 뒤에도 다시 저장할 수 있음');
});
