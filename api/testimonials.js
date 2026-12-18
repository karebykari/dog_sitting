const crypto = require('crypto');
const {
  createTestimonial,
  isConfigured,
  listTestimonials,
} = require('../lib/testimonial-store');

function clean(value, maxLength) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, maxLength) : '';
}

function visitorId(request) {
  const forwarded = String(request.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const address = forwarded || request.socket?.remoteAddress || 'unknown';
  return crypto.createHash('sha256').update(address).digest('hex').slice(0, 24);
}

module.exports = async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (!isConfigured()) {
    return response.status(503).json({ error: 'Testimonials are temporarily unavailable.' });
  }

  try {
    if (request.method === 'GET') {
      return response.status(200).json({ testimonials: await listTestimonials() });
    }
    if (request.method !== 'POST') {
      return response.status(405).json({ error: 'Method not allowed.' });
    }

    const body = typeof request.body === 'string' ? JSON.parse(request.body) : request.body || {};
    if (body.website) return response.status(201).json({ ok: true });

    const testimonial = {
      customerName: clean(body.customerName, 80),
      dogName: clean(body.dogName, 80),
      dogBreed: clean(body.dogBreed, 100),
      rating: Number(body.rating),
      message: clean(body.message, 600),
    };
    if (!testimonial.customerName || !testimonial.dogName || testimonial.message.length < 10) {
      return response.status(400).json({ error: 'Please provide your name, dog’s name, and a testimonial.' });
    }
    if (!Number.isInteger(testimonial.rating) || testimonial.rating < 1 || testimonial.rating > 5) {
      return response.status(400).json({ error: 'Please choose a rating from 1 to 5.' });
    }

    const saved = await createTestimonial(testimonial, visitorId(request));
    return response.status(201).json({ ok: true, testimonial: saved });
  } catch (error) {
    const status = error.code === 'RATE_LIMITED' ? 429 : 400;
    return response.status(status).json({ error: error.message || 'Unable to submit testimonial.' });
  }
};
