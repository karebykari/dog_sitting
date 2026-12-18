const assert = require('assert');

process.env.KV_REST_API_URL = 'https://redis.example.test';
process.env.KV_REST_API_TOKEN = 'test-token';

const handler = require('../api/testimonials');

function responseMock() {
  return {
    statusCode: 200,
    body: null,
    setHeader() {},
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

async function run() {
  const originalFetch = global.fetch;
  let redisCommand;
  global.fetch = async (_url, options) => {
    redisCommand = JSON.parse(options.body);
    return { ok: true, json: async () => ({ result: 'OK' }) };
  };

  try {
    const response = responseMock();
    await handler({
      method: 'POST',
      headers: { 'x-forwarded-for': '192.0.2.1' },
      body: {
        customerName: 'A Customer',
        dogName: 'Buddy',
        dogBreed: 'Beagle',
        rating: '5',
        message: 'Kari took wonderful care of Buddy!',
      },
    }, response);
    assert.strictEqual(response.statusCode, 201);
    assert.strictEqual(response.body.testimonial.rating, 5);
    assert.strictEqual(redisCommand[0], 'EVAL');
    assert.doesNotMatch(JSON.stringify(redisCommand), /192\.0\.2\.1/);

    const invalid = responseMock();
    await handler({ method: 'POST', headers: {}, body: { rating: '5' } }, invalid);
    assert.strictEqual(invalid.statusCode, 400);
  } finally {
    global.fetch = originalFetch;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
  }

  console.log('Testimonial tests passed.');
}

run().catch(error => {
  console.error(error);
  process.exit(1);
});
