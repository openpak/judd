const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createHash, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const http = require('node:http');
const express = require('express');
const { createPostgresStore } = require('../src/store/postgres');
const { validation_schema } = require('../src/titles/splatoon');

const contentType = 'multipart/form-data; boundary=fixture';
const keys = Object.keys(validation_schema.describe().keys);

// Candidate legacy fields for compatibility testing only. No collected player data.
const modernOnly = new Set(('FesPower BestFesPower Money Shell TotalBonusShell MatchingTime IsRematch ' +
	'SaveDataCorrupted DisconnectedPId DisconnectedMemHash IsNetworkBurst BottleneckPlayerNum MaxSilenceFrame MemoryHash').split(' '));

function report(pid, round, legacy = false) {
	const team = pid <= 4 ? 0 : 1;
	const values = { PId: pid, FesID: 254, FesTeam: team, SessionID: 77, StartNetworkTime: 100 + round,
		IsWinGame: Number(team === round), IsRematch: round, Paint: 100 };
	const fields = legacy ? keys.filter(k => !modernOnly.has(k)).concat('RemainCount_Alpha', 'RemainCount_Bravo') : keys;
	return Buffer.from(fields.map(k => {
		const part = k === 'FaceImg' ? '; filename="test.tga"\r\nContent-Type: image/tga' : '';
		const value = k === 'FaceImg' ? '\0\xff\0' : values[k] ?? 1;
		return `--fixture\r\nContent-Disposition: form-data; name="${k}"${part}\r\n\r\n${value}\r\n`;
	}).join('') + '--fixture--\r\n', 'latin1');
}

async function listener(t, store) {
	const app = express();
	app.locals.store = store;
	for (const name of ['title-code', 'raw-body', 'validate-boss-digest', 'copy-request-stream', 'validate-multipart'])
		app.use(require('../src/middleware/' + name));
	app.use(require('../src/routes/post'));
	app.use((_err, _req, res, _next) => res.status(500).send('error'));
	const server = app.listen(0, '127.0.0.1');
	await once(server, 'listening');
	t.after(() => new Promise(resolve => server.close(resolve)));
	return server.address().port;
}

async function post(port, body, corrupt = false) {
	if (process.env.QUAY_UPLOAD_TEST && !corrupt) {
		const proc = spawn(process.env.QUAY_UPLOAD_TEST, [], { env: { ...process.env, QUAY_JUDD_LOOPBACK_PORT: String(port) } });
		let status = '';
		proc.stdout.on('data', chunk => { status += chunk; });
		proc.stdin.end(body);
		const [code] = await once(proc, 'close');
		assert.equal(code, 0);
		return Number(status);
	}
	const req = http.request({ hostname: '127.0.0.1', port, path: '/post', method: 'POST', headers: {
		Host: 'wup-agmj.app.nintendo.net', 'Content-Type': contentType, 'Content-Length': body.length,
		'X-Boss-UniqueId': randomUUID(), 'X-Boss-Digest': corrupt ? 'bad' : createHash('sha1').update(body).digest('hex')
	} });
	req.end(body);
	const [res] = await once(req, 'response');
	res.resume();
	return res.statusCode;
}

test('multipart accepts current fields and rejects legacy candidates and damaged digests', async t => {
	const saved = [];
	const port = await listener(t, { saveResult: row => saved.push(row) });
	assert.equal(await post(port, report(1, 0, true)), 500);
	assert.equal(await post(port, report(1, 0), true), 500);
	assert.equal(await post(port, report(1, 0)), 200);
	assert.equal(saved.length, 1);
	assert.ok(saved[0].bossUniqueId);
	assert.deepEqual(saved[0].resultData.FaceImg, Buffer.from([0, 255, 0]));
});

test('eight reporters, a retry and a rematch', { skip: !process.env.JUDD_TEST_DATABASE_URL }, async t => {
	const url = new URL(process.env.JUDD_TEST_DATABASE_URL);
	const schema = 'fixture_' + randomUUID().replaceAll('-', '');
	url.searchParams.set('options', '-c search_path=' + schema);
	const store = createPostgresStore(url.href);
	await store.pool.query('CREATE SCHEMA ' + schema);
	t.after(async () => {
		try { await store.pool.query('DROP SCHEMA ' + schema + ' CASCADE'); }
		finally { await store.close(); }
	});
	await store.connect();
	const port = await listener(t, store);
	for (const round of [0, 1]) {
		await Promise.all(Array.from({ length: 8 }, async (_, i) => {
			assert.equal(await post(port, report(i + 1, round)), 200);
		}));
		if (!round) assert.equal(await post(port, report(1, 0)), 200);
		assert.deepEqual(await store.festival(254), { matches: round + 1, players: 8 });
	}
	const groups = (await store.teamGroups(254)).sort((a, b) => a._id - b._id);
	assert.deepEqual(groups.map(g => [g.players, g.matches, g.wins, g.paint]), [[4, 2, 1, 800], [4, 2, 1, 800]]);
	for (let pid = 1; pid <= 8; pid++) assert.equal((await store.history(pid)).length, 2);
	const { rows } = await store.pool.query("SELECT count(*)::int AS n FROM judd_results WHERE result_data ?| array['FaceImg','MiiName']");
	assert.equal(rows[0].n, 0);
});

test('unparsed and empty reports fail before hashing or copying the body', () => {
	const validate = require('../src/middleware/validate-boss-digest');
	for (const rawBody of [undefined, Buffer.alloc(0)]) {
		let sent;
		const response = {
			status(code) { assert.equal(code, 500); return this; },
			send(body) { sent = body; }
		};
		validate({ rawBody, headers: {} }, response, () => assert.fail('continued without a body'));
		assert.equal(sent, 'error');
	}
});
