// Seed queue merge: the weekly refresh adds new hosts to the capture queue without disturbing it.
// Intent of the source address tests: issue #93. webike.net is a Japanese shop whose Thai pages are at thai.webike.net, the address
// in the Chrome list, but the queue kept only webike.net. It waited in the queue when this was found, so old lines need it too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mergeIntoQueue, writeFileAtomically } from '../src/seed-queue-merge.mjs';

const line = (host, source = 'crux') => JSON.stringify({ url: `https://www.${host}/`, host, source });
const product = (domain, source = 'crux') => ({ domain, name: domain, category: 'News', kinds: ['website'], source, cruxRank: 1000 });

test('existing lines keep their text and order, and new hosts go on the end', () => {
  const queueText = `${line('b.com')}\nhttps://a.com/home\n${line('c.com')}\n`;
  const { text, added } = mergeIntoQueue({ queueText, products: [product('z.com'), product('d.com', 'seed')], blocklist: [] });
  assert.ok(text.startsWith(queueText));
  assert.deepEqual(text.slice(queueText.length).trim().split('\n').map((l) => JSON.parse(l)), [
    { url: 'https://z.com/', host: 'z.com', source: 'crux' },
    { url: 'https://d.com/', host: 'd.com', source: 'seed' },
  ]);
  assert.deepEqual(added.map((e) => e.host), ['z.com', 'd.com']);
});

test('a host already in the queue is not added, whatever form its line has', () => {
  const queueText = `${line('b.com')}\nwww.a.com/home\n# a note\n`;
  const { text, added } = mergeIntoQueue({ queueText, products: [product('b.com'), product('a.com'), product('e.com'), product('e.com')], blocklist: [] });
  assert.deepEqual(added.map((e) => e.host), ['e.com']);
  assert.equal(text.split('\n').filter((l) => l.includes('e.com')).length, 1);
});

test('a blocklisted host or subdomain of one is never added', () => {
  const { added } = mergeIntoQueue({ queueText: '', products: [product('bad.co.th'), product('news.bad.co.th'), product('ok.co.th')], blocklist: ['bad.co.th'] });
  assert.deepEqual(added.map((e) => e.host), ['ok.co.th']);
});

test('a queue that does not end in a newline still gets its new line on its own line', () => {
  const { text } = mergeIntoQueue({ queueText: line('b.com'), products: [product('z.com')], blocklist: [] });
  assert.deepEqual(text.trim().split('\n').map((l) => JSON.parse(l).host), ['b.com', 'z.com']);
});

test('nothing new leaves the text unchanged', () => {
  const queueText = `${line('b.com')}\n`;
  assert.equal(mergeIntoQueue({ queueText, products: [product('b.com')], blocklist: [] }).text, queueText);
});

test('the address a site was found at goes into its line, old or new, and nothing else changes', () => {
  const webike = '{"url":"https://webike.net/","host":"webike.net","source":"crux"}';
  const queueText = `${line('b.com')}\n${webike}\nhttps://kex-express.com/\n`;
  const sourceAddresses = [
    { domain: 'webike.net', sourceAddress: 'https://thai.webike.net' },
    { domain: 'kex-express.com', sourceAddress: 'https://th.kex-express.com' },
    { domain: 'my-best.com', sourceAddress: 'https://th.my-best.com' },
  ];
  const refresh = { products: [product('b.com'), product('my-best.com')], sourceAddresses, blocklist: [] }; // webike.net got no slot
  const { text, added, readdressed } = mergeIntoQueue({ queueText, ...refresh });
  assert.deepEqual(text.split('\n'), [
    line('b.com'),
    '{"url":"https://webike.net/","host":"webike.net","source":"crux","sourceAddress":"https://thai.webike.net"}',
    'https://kex-express.com/',
    '{"url":"https://my-best.com/","host":"my-best.com","source":"crux","sourceAddress":"https://th.my-best.com"}',
    '',
  ]);
  assert.deepEqual([added.length, readdressed], [1, 1]);
  assert.deepEqual(mergeIntoQueue({ queueText: text, ...refresh }), { text, added: [], readdressed: 0 });
});

test('the atomic write replaces the file by rename and leaves no temp file behind', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'queue-'));
  const file = path.join(dir, 'seed/queue.jsonl');
  writeFileAtomically(file, 'one\n');
  const inodeBefore = fs.statSync(file).ino;
  const reader = fs.openSync(file, 'r');
  writeFileAtomically(file, 'two\n');

  assert.equal(fs.readFileSync(file, 'utf8'), 'two\n');
  assert.notEqual(fs.statSync(file).ino, inodeBefore, 'written in place, not replaced');
  assert.equal(fs.readFileSync(reader, 'utf8'), 'one\n', 'a reader that already opened the file saw it change');
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['queue.jsonl']);
  fs.closeSync(reader);
  fs.rmSync(dir, { recursive: true });
});
