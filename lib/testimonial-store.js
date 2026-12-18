const crypto = require('crypto');

const REDIS_URL =
  process.env.TEMP_RESTORE_KV_REST_API_URL ||
  process.env.UPSTASH_REDIS_REST_URL ||
  process.env.KV_REST_API_URL;
const REDIS_TOKEN =
  process.env.TEMP_RESTORE_KV_REST_API_TOKEN ||
  process.env.UPSTASH_REDIS_REST_TOKEN ||
  process.env.KV_REST_API_TOKEN;
const TESTIMONIAL_PREFIX = 'kbk:testimonial:';
const TESTIMONIALS_INDEX = 'kbk:testimonials';

function isConfigured() {
  return Boolean(REDIS_URL && REDIS_TOKEN);
}

async function redis(command) {
  if (!isConfigured()) {
    const error = new Error('Testimonial storage is not configured.');
    error.code = 'STORAGE_NOT_CONFIGURED';
    throw error;
  }

  const response = await fetch(REDIS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${REDIS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error(data.error || 'Unable to save testimonial.');
  return data.result;
}

async function listTestimonials(limit = 50) {
  const keys = await redis(['ZRANGE', TESTIMONIALS_INDEX, 0, limit - 1, 'REV']);
  if (!keys.length) return [];
  const payloads = await redis(['MGET', ...keys]);
  return payloads.filter(Boolean).map(JSON.parse);
}

async function createTestimonial(testimonial, visitorId) {
  const id = crypto.randomUUID();
  const key = `${TESTIMONIAL_PREFIX}${id}`;
  const rateKey = `kbk:testimonial-rate:${visitorId}`;
  const saved = { ...testimonial, id, createdAt: new Date().toISOString() };
  const script = `
    if redis.call("EXISTS", KEYS[1]) == 1 then return "RATE_LIMITED" end
    redis.call("SET", KEYS[1], "1", "EX", 900)
    redis.call("SET", KEYS[2], ARGV[1])
    redis.call("ZADD", KEYS[3], ARGV[2], KEYS[2])
    return "OK"
  `;
  const result = await redis([
    'EVAL', script, 3, rateKey, key, TESTIMONIALS_INDEX,
    JSON.stringify(saved), Date.now(),
  ]);
  if (result === 'RATE_LIMITED') {
    const error = new Error('Please wait 15 minutes before submitting another testimonial.');
    error.code = 'RATE_LIMITED';
    throw error;
  }
  return saved;
}

module.exports = { createTestimonial, isConfigured, listTestimonials };
