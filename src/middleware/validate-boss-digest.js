const crypto = require('crypto');

function validateBOSSDigestMiddleware(request, response, next) {
	// Requests without a parsed body cannot carry a valid match report.
	// Keep the console's failure response without passing undefined to crypto.
	if (!Buffer.isBuffer(request.rawBody) || request.rawBody.length === 0) {
		return response.status(500).send('error');
	}
	const calculatedHash = crypto.createHash('sha1').update(request.rawBody).digest('hex');
	const expectedHash = request.headers['x-boss-digest'];

	if (calculatedHash !== expectedHash) {
		return next('Provided BOSS digest does not match the calculated hash');
	}

	next();
}

module.exports = validateBOSSDigestMiddleware;