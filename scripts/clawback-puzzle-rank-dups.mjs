/**
 * 扣回拼图日榜/连冠因并发结算重复发放的积分。
 * 用法：
 *   node scripts/clawback-puzzle-rank-dups.mjs           # 仅预览
 *   node scripts/clawback-puzzle-rank-dups.mjs --apply   # 执行扣回
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const APPLY = process.argv.includes('--apply');
const CLAWBACK_REASON = 'admin_repair';
const CLAWBACK_FIX = 'puzzle_rank_dup_clawback';

function loadDotEnv() {
  const p = path.join(ROOT, '.env');
  if (!fs.existsSync(p)) return;
  fs.readFileSync(p, 'utf8')
    .split(/\r?\n/)
    .forEach((line) => {
      const s = line.trim();
      if (!s || s.startsWith('#')) return;
      const i = s.indexOf('=');
      if (i <= 0) return;
      const k = s.slice(0, i).trim();
      let v = s.slice(i + 1).trim();
      if (
        (v.startsWith('"') && v.endsWith('"')) ||
        (v.startsWith("'") && v.endsWith("'"))
      ) {
        v = v.slice(1, -1);
      }
      if (!process.env[k]) process.env[k] = v;
    });
}

loadDotEnv();

const tcb = await import('@cloudbase/node-sdk');
const app = tcb.default.init({
  env: process.env.TCB_ENV,
  secretId: process.env.TCB_SECRET_ID,
  secretKey: process.env.TCB_SECRET_KEY,
});
const db = app.database();
const _ = db.command;

function toMs(v) {
  if (v == null) return 0;
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'object' && v.$date != null) return Number(v.$date) || 0;
  const n = Date.parse(String(v));
  return Number.isFinite(n) ? n : 0;
}

function shanghai(ms) {
  if (!ms) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const g = (t) => (parts.find((p) => p.type === t) || {}).value || '';
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}:${g('second')}`;
}

async function fetchAllWhere(collection, where, orderField = 'createdAt') {
  const pageSize = 100;
  let skip = 0;
  const all = [];
  while (true) {
    let query = db.collection(collection).where(where);
    if (orderField) query = query.orderBy(orderField, 'asc');
    const snap = await query.skip(skip).limit(pageSize).get();
    const rows = snap.data || [];
    all.push(...rows);
    if (rows.length < pageSize) break;
    skip += pageSize;
    if (skip >= 20000) break;
  }
  return all;
}

async function recordPointsLog(opts) {
  const openid = String(opts.openid || '').trim();
  const delta = Math.trunc(Number(opts.delta) || 0);
  if (!openid || !delta) return;
  await db.collection('points_logs').add({
    openid,
    delta,
    balance: Math.max(0, Number(opts.balance) || 0),
    reason: opts.reason || CLAWBACK_REASON,
    title: String(opts.title || '拼图日榜重复扣回').slice(0, 40),
    meta: opts.meta || {},
    createdAt: db.serverDate(),
  });
}

function docData(snap) {
  const raw = snap && snap.data;
  if (Array.isArray(raw)) return raw[0] || null;
  return raw || null;
}

async function applyUserPoints(opts) {
  const openid = String(opts.openid || '').trim();
  const snap = await db.collection('users').doc(openid).get();
  const row = docData(snap) || {};
  const prev = Math.max(0, Number(row.points) || 0);
  const vip = Math.max(0, Number(row.vipMonthQuota) || 0);
  let delta = Math.trunc(Number(opts.delta) || 0);
  let next = Math.max(0, prev + delta);
  delta = next - prev;
  if (!delta) return { prev, next, delta: 0, skipped: true };
  await db.collection('users').doc(openid).update({
    points: _.inc(delta),
    updatedAt: db.serverDate(),
  });
  await recordPointsLog({
    openid,
    delta,
    balance: next + vip,
    reason: opts.reason,
    title: opts.title,
    meta: opts.meta,
  });
  return { prev, next, delta, skipped: false };
}

console.log(APPLY ? '=== APPLY MODE ===' : '=== DRY RUN（加 --apply 才会扣） ===');

const awardLogs = await fetchAllWhere('points_logs', {
  reason: _.in(['puzzle_rank', 'puzzle_streak']),
});
console.log(`award logs: ${awardLogs.length}`);

const already = new Set();
try {
  const markers = await fetchAllWhere('puzzle_rank_clawbacks', {}, 'appliedAt');
  markers.forEach((r) => {
    if (r && r.groupKey) already.add(String(r.groupKey));
  });
  console.log(`existing clawback markers: ${markers.length}`);
} catch (e) {
  console.log('clawback markers: none yet');
}
try {
  const doneLogs = await fetchAllWhere('points_logs', {
    reason: CLAWBACK_REASON,
  });
  doneLogs.forEach((r) => {
    if (r.meta && r.meta.fix === CLAWBACK_FIX) {
      (r.meta.groupKeys || []).forEach((k) => already.add(String(k)));
      if (r.meta.groupKey) already.add(String(r.meta.groupKey));
    }
  });
} catch (e) {
  /* ignore */
}

/** groupKey = openid|settleId|reason|slot */
const groups = new Map();
for (const row of awardLogs) {
  const openid = String(row.openid || '').trim();
  const settleId = String((row.meta && row.meta.settleId) || '').trim();
  const reason = String(row.reason || '');
  if (!openid || !settleId) continue;
  let slot = '';
  if (reason === 'puzzle_rank') {
    slot = `rank:${Math.max(1, Number(row.meta && row.meta.rank) || 1)}`;
  } else if (reason === 'puzzle_streak') {
    slot = `streak:${Math.max(1, Number(row.meta && row.meta.streak) || 1)}`;
  } else {
    slot = 'other';
  }
  const groupKey = `${openid}|${settleId}|${reason}|${slot}`;
  if (!groups.has(groupKey)) groups.set(groupKey, []);
  groups.get(groupKey).push(row);
}

const dupGroups = [];
for (const [groupKey, rows] of groups.entries()) {
  if (rows.length <= 1) continue;
  rows.sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt) || String(a._id).localeCompare(String(b._id)));
  const keep = rows[0];
  const extras = rows.slice(1);
  const excess = extras.reduce((s, r) => s + (Number(r.delta) || 0), 0);
  if (excess <= 0) continue;
  dupGroups.push({
    groupKey,
    openid: keep.openid,
    settleId: keep.meta.settleId,
    reason: keep.reason,
    slot: groupKey.split('|').pop(),
    keepId: keep._id,
    keepDelta: Number(keep.delta) || 0,
    excess,
    n: rows.length,
    times: rows.map((r) => shanghai(toMs(r.createdAt))),
    extraIds: extras.map((r) => r._id),
  });
}

dupGroups.sort((a, b) => a.openid.localeCompare(b.openid) || a.settleId.localeCompare(b.settleId));

const byUser = new Map();
for (const g of dupGroups) {
  if (already.has(g.groupKey)) {
    g.skipped = 'already_clawed';
    continue;
  }
  if (!byUser.has(g.openid)) byUser.set(g.openid, { openid: g.openid, excess: 0, groups: [] });
  const u = byUser.get(g.openid);
  u.excess += g.excess;
  u.groups.push(g);
}

console.log(`\nduplicate groups: ${dupGroups.length}`);
console.log(`users to claw: ${byUser.size}`);
console.log(
  `total excess points: ${[...byUser.values()].reduce((s, u) => s + u.excess, 0)}`,
);

for (const u of byUser.values()) {
  let nick = '';
  try {
    const snap = await db.collection('users').doc(u.openid).get();
    const row = docData(snap) || {};
    nick = row.nickName || '';
    u.pointsBefore = Math.max(0, Number(row.points) || 0);
  } catch (e) {
    u.pointsBefore = null;
  }
  console.log(
    `\n${nick || '(no nick)'}  ${u.openid}  excess=${u.excess}  points=${u.pointsBefore}`,
  );
  u.groups.forEach((g) => {
    console.log(
      `  ${g.settleId}  ${g.reason}/${g.slot}  x${g.n}  keep+${g.keepDelta}  claw-${g.excess}  @ ${g.times.join(' | ')}`,
    );
  });
}

const alreadyList = dupGroups.filter((g) => g.skipped === 'already_clawed');
if (alreadyList.length) {
  console.log(`\nalready clawed groups: ${alreadyList.length}`);
}

if (!APPLY) {
  console.log('\n预览结束。确认无误后执行：node scripts/clawback-puzzle-rank-dups.mjs --apply');
  process.exit(0);
}

console.log('\n=== applying clawbacks ===');
const results = [];
for (const u of byUser.values()) {
  const deduct = -Math.abs(u.excess);
  try {
    const res = await applyUserPoints({
      openid: u.openid,
      delta: deduct,
      reason: CLAWBACK_REASON,
      title: '拼图日榜重复发放扣回',
      meta: {
        fix: CLAWBACK_FIX,
        excess: u.excess,
        groupKeys: u.groups.map((g) => g.groupKey),
        groups: u.groups.map((g) => ({
          groupKey: g.groupKey,
          settleId: g.settleId,
          reason: g.reason,
          slot: g.slot,
          excess: g.excess,
          n: g.n,
          keepId: g.keepId,
          extraIds: g.extraIds,
        })),
      },
    });

    for (const g of u.groups) {
      const docId = g.groupKey.replace(/\|/g, '__').slice(0, 128);
      try {
        await db.collection('puzzle_rank_clawbacks').doc(docId).set({
          groupKey: g.groupKey,
          openid: u.openid,
          settleId: g.settleId,
          reason: g.reason,
          slot: g.slot,
          excess: g.excess,
          appliedAt: db.serverDate(),
          fix: CLAWBACK_FIX,
          pointsDelta: res.delta,
        });
      } catch (e) {
        try {
          await db.createCollection('puzzle_rank_clawbacks');
        } catch (e2) {
          /* exists */
        }
        await db.collection('puzzle_rank_clawbacks').doc(docId).set({
          groupKey: g.groupKey,
          openid: u.openid,
          settleId: g.settleId,
          reason: g.reason,
          slot: g.slot,
          excess: g.excess,
          appliedAt: db.serverDate(),
          fix: CLAWBACK_FIX,
          pointsDelta: res.delta,
        });
      }
    }

    results.push({
      openid: u.openid,
      excess: u.excess,
      delta: res.delta,
      prev: res.prev,
      next: res.next,
      ok: true,
    });
    console.log(`OK ${u.openid} ${res.prev} -> ${res.next} (delta ${res.delta})`);
  } catch (e) {
    results.push({ openid: u.openid, excess: u.excess, ok: false, error: e.message });
    console.error(`FAIL ${u.openid}`, e.message);
  }
}

console.log('\n=== summary ===');
console.log(JSON.stringify(results, null, 2));
console.log(
  `clawed users=${results.filter((r) => r.ok).length} points=${results.reduce((s, r) => s + (r.ok ? Math.abs(r.delta || 0) : 0), 0)}`,
);
