const express = require('express');
const morgan = require('morgan');
const routes = require('./routes')
const titleCodeMiddleware = require('./middleware/title-code');
const rawBodyMiddleware = require('./middleware/raw-body');
const validateBOSSDigestMiddleware = require('./middleware/validate-boss-digest');
const copyRequestStreamMiddleware = require('./middleware/copy-request-stream');
const validateMultipartMiddleware = require('./middleware/validate-multipart');
const { createStore } = require('./store');
const config = require('./config');
const { createApi } = require('./api');

const store = createStore();
const app = express();
app.locals.store = store;
app.disable('x-powered-by');
const { port } = config.http;

app.use(morgan('dev'));
app.use(titleCodeMiddleware);
app.use(rawBodyMiddleware);
app.use(validateBOSSDigestMiddleware);
app.use(copyRequestStreamMiddleware);
app.use(validateMultipartMiddleware);
app.use(routes.post);

// * 404 error handler
app.use((request, response) => {
	const protocol = request.protocol;
	const hostname = request.hostname;
	const opath = request.originalUrl;

	const fullUri = `${protocol}://${hostname}${opath}`;

	console.warn(`HTTP 404 at ${fullUri}`);

	response.sendStatus(404);
});

// * Need to define all 4 of these to pick up errors
app.use((error, request, response, next) => {
	console.log(error);
	// * 5XX means a server error, but this would be a 4XX client error
	// * (wrong body or hash provided)
	// * The real server sends 500 for all errors, however, so leave as is
	return response.status(500).send('error');
});

async function main() {
	await store.connect();

	const game = app.listen(port);
	const api = createApi(store).listen(config.http.apiPort);

	let stopping = false;
	function shutdown() {
		if (stopping) {
			return;
		}
		stopping = true;
		setTimeout(() => {
			console.warn('Shutdown deadline reached, closing remaining connections');
			process.exit(0);
		}, 6000).unref();

		async function drain() {
			const pending = [game, api].map(server => new Promise((resolve, reject) => {
				if (!server) {
					resolve();
					return;
				}
				server.close(error => error ? reject(error) : resolve());
			}));
			await Promise.all(pending);
			await store.close();
		}

		drain().then(() => process.exit(0), error => {
			console.error(error);
			process.exit(1);
		});
	}

	process.on('SIGTERM', shutdown);
	process.on('SIGINT', shutdown);

	console.log(`Server listening on http://localhost:${port}, read API on ${config.http.apiPort}, store ${store.kind}`);
}

main().catch(error => {
	console.error(error);
	process.exit(1);
});
