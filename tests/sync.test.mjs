import assert from 'node:assert/strict';
import { flatten, unflatten, stamp, merge, emptyMeta, normalizeCode } from '../shared/sync-merge.mjs';
import { makeHandler } from '../netlify/functions/sync.mjs';
import { memoryStore } from './memory-store.mjs';

// 1. 同步碼格式
assert.equal(normalizeCode('abcd2345'), 'ABCD-2345');
assert.equal(normalizeCode('ABCD-2345'), 'ABCD-2345');
assert.equal(normalizeCode('ABCD-0345'), null); // 0 不在字母表
assert.equal(normalizeCode('xyz'), null);

// 2. 攤平／還原保留順序
const db = { userItems: [{ id: 'u1', name: 'A' }, { id: 'u2', name: 'B' }], edits: { t1: { note: 'x' } }, hidden: ['o3'], looks: [{ id: 'l2' }, { id: 'l1' }], calendar: { '2026-12-20': { lookId: 'l1' } }, wear: { t1: ['2026-12-01'] } };
const meta = emptyMeta(); stamp({}, flatten({ ...db, looks: [{ id: 'l1' }] }), meta, 100); stamp(flatten({ ...db, looks: [{ id: 'l1' }] }), flatten(db), meta, 200);
const back = unflatten(flatten(db), meta.born);
assert.deepEqual(back.userItems.map((x) => x.id), ['u1', 'u2']);
assert.deepEqual(back.looks.map((x) => x.id), ['l2', 'l1'], '新的造型卡在前');
assert.deepEqual(back.hidden, ['o3']);

// 3. 合併：各取比較新的、刪除會贏過舊資料
const phone = { entries: { 'u:a': { n: 1 }, 'u:b': { n: 'phone' } }, meta: { upd: { 'u:a': 10, 'u:b': 30 }, del: { 'u:c': 25 }, born: {} } };
const pc = { entries: { 'u:b': { n: 'pc' }, 'u:c': { n: 'old' }, 'u:d': { n: 'new' } }, meta: { upd: { 'u:b': 20, 'u:c': 5, 'u:d': 40 }, del: {}, born: {} } };
const m = merge(phone, pc);
assert.deepEqual(Object.keys(m.entries).sort(), ['u:a', 'u:b', 'u:d']);
assert.equal(m.entries['u:b'].n, 'phone');
assert.ok(m.meta.del['u:c'], '在手機刪掉的不會被救回');
assert.deepEqual(merge(pc, phone).entries, m.entries, '合併結果與順序無關');

// 4. 伺服器流程
const store = memoryStore();
const handler = makeHandler(() => store);
const call = async (method, q = '', body) => { const r = await handler(new Request('https://x/api/sync' + q, { method, body: body && JSON.stringify(body) })); return { status: r.status, body: r.headers.get('content-type').includes('json') ? await r.json() : await r.text() }; };
const { body: { code } } = await call('POST', '', { action: 'create' });
assert.ok(normalizeCode(code));
assert.equal((await call('GET', `?code=ZZZZ-ZZZZ`)).status, 404);
let r = await call('GET', `?code=${code}&rev=0`); assert.equal(r.body.same, true);
r = await call('POST', '', { action: 'put', code, baseRev: 0, entries: { 'u:a': { image: 'img:abcdef0123456789' } }, meta: emptyMeta() }); assert.equal(r.body.rev, 1);
r = await call('POST', '', { action: 'put', code, baseRev: 0, entries: {}, meta: emptyMeta() }); assert.equal(r.status, 409, '版本衝突要回 409');
assert.equal(r.body.rev, 1);
r = await call('POST', '', { action: 'missing', code, hashes: ['abcdef0123456789'] }); assert.deepEqual(r.body.missing, ['abcdef0123456789']);
r = await call('POST', '', { action: 'img', code, hash: 'abcdef0123456789', data: 'data:image/png;base64,AAAA' }); assert.equal(r.status, 200);
r = await call('POST', '', { action: 'missing', code, hashes: ['abcdef0123456789'] }); assert.deepEqual(r.body.missing, []);
r = await call('GET', `?code=${code}&img=abcdef0123456789`); assert.equal(r.body, 'data:image/png;base64,AAAA');
r = await call('POST', '', { action: 'img', code, hash: 'abcdef0123456789', data: 'javascript:alert(1)' }); assert.equal(r.status, 400);
console.log('同步測試全部通過');
