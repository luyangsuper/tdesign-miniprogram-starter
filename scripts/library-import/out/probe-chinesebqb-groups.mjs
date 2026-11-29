import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');

for (const p of [path.join(ROOT, '.env')]) {
  if (!fs.existsSync(p)) continue;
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

const tcb = await import('@cloudbase/node-sdk');
const app = tcb.default.init({
  env: process.env.TCB_ENV,
  secretId: process.env.TCB_SECRET_ID,
  secretKey: process.env.TCB_SECRET_KEY,
});
const db = app.database();

const src = await db.collection('lib_sources').doc('chinesebqb').get();
const srcRow = Array.isArray(src.data) ? src.data[0] : src.data;
console.log('source', {
  id: srcRow && srcRow.id,
  title: srcRow && srcRow.title,
  itemCount: srcRow && srcRow.itemCount,
  groupCount: srcRow && srcRow.groupCount,
  status: srcRow && srcRow.status,
  enabled: srcRow && srcRow.enabled,
});

try {
  const c = await db.collection('lib_groups').where({ sourceId: 'chinesebqb' }).count();
  console.log('group count (no status)', c.total);
} catch (e) {
  console.log('count err', e.message || e);
}

try {
  const g = await db
    .collection('lib_groups')
    .where({ sourceId: 'chinesebqb' })
    .limit(3)
    .get();
  console.log(
    'groups sample',
    (g.data || []).map((x) => ({
      id: x._id,
      title: x.title,
      key: x.externalKey,
      status: x.status,
      sort: x.sort,
    })),
  );
} catch (e) {
  console.log('groups query err', e.message || e);
}

try {
  const g2 = await db
    .collection('lib_groups')
    .where({ sourceId: 'chinesebqb', status: 'published' })
    .orderBy('sort', 'asc')
    .limit(5)
    .get();
  console.log(
    'ordered groups',
    (g2.data || []).map((x) => ({
      id: x._id,
      title: x.title,
      key: x.externalKey,
      sort: x.sort,
    })),
  );
} catch (e) {
  console.log('ordered query err', e.message || e);
}

const items = await db.collection('lib_items').where({ sourceId: 'chinesebqb' }).limit(3).get();
console.log(
  'items sample',
  (items.data || []).map((x) => ({
    id: x._id,
    groupKey: x.groupKey,
    groupId: x.groupId,
    name: x.name,
  })),
);

const distinct = new Map();
let skip = 0;
while (distinct.size < 20 && skip < 200) {
  // eslint-disable-next-line no-await-in-loop
  const batch = await db
    .collection('lib_items')
    .where({ sourceId: 'chinesebqb', status: 'published' })
    .skip(skip)
    .limit(100)
    .get();
  const rows = batch.data || [];
  if (!rows.length) break;
  rows.forEach((r) => {
    const k = r.groupKey || '';
    distinct.set(k, (distinct.get(k) || 0) + 1);
  });
  skip += rows.length;
}
console.log('groupKey from items (sample batches)', [...distinct.entries()].slice(0, 20));
