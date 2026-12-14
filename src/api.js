// The read side: aggregate Splatfest tallies, on its own port so it is never reachable
// through the console-facing hostnames (those only route to the upload port).
//
//   GET /api/splatfests                  every festival that has uploads
//   GET /api/splatfests/:id              one festival's per-team tally
//   GET /api/splatfests/:id/participants deduplicated Splatfest participants (Bearer JUDD_HISTORY_KEY)
//   GET /healthz
const { timingSafeEqual } = require('node:crypto');
const express = require('express');
const { shapeFest, shapeFestList } = require('./tally');

function createApi(store, key = process.env.JUDD_HISTORY_KEY) {
	const api = express();
	api.disable('x-powered-by');

	function requireKey(req, res, hasStoreMethod) {
		res.set('Cache-Control', 'no-store');
		if (!key || !hasStoreMethod) {
			res.sendStatus(503);
			return false;
		}
		const expected = Buffer.from('Bearer ' + key);
		const actual = Buffer.from(req.get('Authorization') || '');
		if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
			res.sendStatus(401);
			return false;
		}
		return true;
	}

	api.get('/healthz', (_req, res) => res.send('ok'));

	// Only the companion backend can request the linked player's allow-listed fields.
	api.get('/api/history/:pid', async (req, res, next) => {
		if (!requireKey(req, res, store.history)) return;
		const pid = Number(req.params.pid);
		if (!Number.isInteger(pid) || pid <= 0 || pid > 0xffffffff) return res.sendStatus(400);
		try {
			res.json(await store.history(pid));
		} catch (error) {
			next(error);
		}
	});

	api.get('/api/splatfests', async (_req, res, next) => {
		try {
			res.json(shapeFestList(await store.festGroups()));
		} catch (error) {
			next(error);
		}
	});

	api.get('/api/splatfests/:id/participants', async (req, res, next) => {
		if (!requireKey(req, res, store.participants)) return;
		const festId = Number(req.params.id);
		if (!Number.isInteger(festId) || festId < 0 || festId > 0xffffffff) return res.sendStatus(400);
		try {
			res.json({ festId, namespace: 'wiiu', participants: await store.participants(festId) });
		} catch (error) {
			next(error);
		}
	});

	api.get('/api/splatfests/:id', async (req, res, next) => {
		const festId = Number(req.params.id);
		if (!Number.isInteger(festId) || festId < 0 || festId > 0xffffffff) return res.sendStatus(400);
		try {
			const fest = shapeFest(festId, await store.teamGroups(festId));
			if (store.festival) Object.assign(fest, await store.festival(festId));
			res.json(fest);
		} catch (error) {
			next(error);
		}
	});

	api.use((_req, res) => res.sendStatus(404));
	api.use((error, _req, res, _next) => {
		console.error(error);
		res.status(500).send('error');
	});
	return api;
}

module.exports = { createApi };
