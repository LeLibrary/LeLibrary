// @ts-nocheck
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { clientIp, rateLimit } = require('../src/middleware/rate-limit.ts');

function fakeReq(xff, remoteAddress = '127.0.0.1') {
  const headers = xff ? { 'x-forwarded-for': xff } : {};
  return { headers, ip: xff ? String(xff).split(',')[0].trim() : remoteAddress, socket: { remoteAddress }, connection: { remoteAddress } };
}

test('a rotated leftmost X-Forwarded-For cannot open a fresh limiter bucket', () => {
  const one = fakeReq('1.1.1.1, 203.0.113.9');
  const two = fakeReq('2.2.2.2, 203.0.113.9');
  assert.equal(clientIp(one), clientIp(two));
  // The old req.ip key changed between these two requests; the bucket must not.
  assert.notEqual(one.ip, two.ip);
});

test('a direct connection cannot spoof its identity with X-Forwarded-For', () => {
  const direct = fakeReq('1.1.1.1, 203.0.113.9', '198.51.100.7');
  assert.equal(clientIp(direct), '198.51.100.7');
  const behindProxy = fakeReq('1.1.1.1, 203.0.113.9', '127.0.0.1');
  assert.equal(clientIp(behindProxy), '203.0.113.9');
});

test('a limiter shared by two spoofed requests still counts both', () => {
  const buckets = require('../src/middleware/rate-limit.ts').rateLimitBuckets;
  buckets.clear();
  const limited = rateLimit({ max: 1, scope: 'identity-test' });
  const called = [];
  const next = () => called.push('next');
  limited(fakeReq('1.1.1.1, 203.0.113.9'), { status: () => ({ json: () => {} }) }, next);
  limited(fakeReq('2.2.2.2, 203.0.113.9'), { status: () => ({ json: () => {} }) }, next);
  assert.equal(called.length, 1);
  assert.equal(buckets.size, 1);
  buckets.clear();
});

test('there is no anonymous config-driven catalogue preview endpoint', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'catalog.ts'), 'utf8');
  assert.equal(source.includes("app.post('/api/preview'"), false);
});
