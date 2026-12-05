import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import https from 'node:https';
import net from 'node:net';
import { VEYRA_COACH_SYSTEM_PROMPT } from './ai-coach-policy.mjs';

export const AI_REQUEST_TIMEOUT_MS = 20_000;
export const AI_DNS_TIMEOUT_MS = 5_000;
export const AI_MAX_REQUEST_BYTES = 96 * 1024;
export const AI_MAX_RESPONSE_BYTES = 1024 * 1024;
export const AI_DEFAULT_MAX_OUTPUT_TOKENS = 600;
export const AI_MAX_OUTPUT_TOKENS = 8_192;

const BLOCKED_IPV4 = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['168.63.129.16', 32],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.31.196.0', 24],
  ['192.52.193.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['192.175.48.0', 24],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
].map(([address, prefix]) => [ipv4ToNumber(address), prefix]);

function ipv4ToNumber(address) {
  if (net.isIP(address) !== 4) return -1;
  return address.split('.').reduce((value, part) => ((value << 8) | Number(part)) >>> 0, 0);
}

function inCidr(addressNumber, networkNumber, prefix) {
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (addressNumber & mask) === (networkNumber & mask);
}

export function isPublicIPv4(address) {
  const number = ipv4ToNumber(address);
  if (number < 0) return false;
  return !BLOCKED_IPV4.some(([network, prefix]) => inCidr(number, network, prefix));
}

function fail(code) {
  throw new Error(code);
}

export function parseProviderBaseUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length < 8 || rawUrl.length > 2048) fail('AI_PROVIDER_URL_INVALID');
  let url;
  try { url = new URL(rawUrl); } catch { fail('AI_PROVIDER_URL_INVALID'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) fail('AI_PROVIDER_URL_INVALID');
  if (url.port && url.port !== '443') fail('AI_PROVIDER_PORT_NOT_ALLOWED');
  const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname || net.isIP(hostname) !== 0 || !hostname.includes('.')) fail('AI_PROVIDER_HOST_NOT_ALLOWED');
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') ||
      hostname.endsWith('.internal') || hostname.endsWith('.test') || hostname.endsWith('.invalid') ||
      hostname.endsWith('.example')) fail('AI_PROVIDER_HOST_NOT_ALLOWED');
  url.hostname = hostname;
  url.port = '';
  url.pathname = url.pathname.replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  return url;
}

export async function resolvePublicProviderUrl(rawUrl, { resolveDns = dns.lookup, timeoutMs = AI_DNS_TIMEOUT_MS } = {}) {
  const url = parseProviderBaseUrl(rawUrl);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 10 || timeoutMs > 15_000) fail('AI_PROVIDER_DNS_TIMEOUT');
  let records;
  let timer;
  try {
    records = await Promise.race([
      Promise.resolve().then(() => resolveDns(url.hostname, { all: true, verbatim: true, family: 4 })),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('AI_PROVIDER_DNS_TIMEOUT')), timeoutMs); }),
    ]);
  } catch (error) {
    if (error?.message === 'AI_PROVIDER_DNS_TIMEOUT') fail('AI_PROVIDER_DNS_TIMEOUT');
    fail('AI_PROVIDER_DNS_FAILED');
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (!Array.isArray(records) || records.length === 0) fail('AI_PROVIDER_DNS_FAILED');
  if (records.length > 16) fail('AI_PROVIDER_HOST_NOT_ALLOWED');
  const addresses = records.map((record) => record?.address);
  if (records.some((record) => record?.family !== 4 || !isPublicIPv4(record.address))) fail('AI_PROVIDER_HOST_NOT_ALLOWED');
  return { url, hostname: url.hostname, address: addresses[0] };
}

function pinnedLookup(expectedHostname, pinnedAddress) {
  return (hostname, options, callback) => {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    const normalized = String(hostname || '').toLowerCase().replace(/\.$/, '');
    if (normalized !== expectedHostname) return callback(new Error('AI_PROVIDER_DNS_MISMATCH'));
    if (options?.all) return callback(null, [{ address: pinnedAddress, family: 4 }]);
    return callback(null, pinnedAddress, 4);
  };
}

function validateChatInput({ apiKey, model, messages, maxOutputTokens }) {
  if (typeof apiKey !== 'string' || !apiKey.trim() || apiKey.length > 8192 || /[\u0000-\u001f\u007f]/.test(apiKey)) fail('AI_PROVIDER_CREDENTIAL_INVALID');
  if (typeof model !== 'string' || !model.trim() || model.length > 200 || /[\r\n\u0000-\u001f]/.test(model)) fail('AI_PROVIDER_MODEL_INVALID');
  if (maxOutputTokens !== undefined && (!Number.isInteger(maxOutputTokens) || maxOutputTokens < 64 || maxOutputTokens > AI_MAX_OUTPUT_TOKENS)) fail('AI_PROVIDER_OUTPUT_LIMIT_INVALID');
  if (!Array.isArray(messages) || messages.length < 2 || messages.length > 12) fail('AI_PROVIDER_MESSAGES_INVALID');
  if (messages[0]?.role !== 'system' || messages[0]?.content !== VEYRA_COACH_SYSTEM_PROMPT) fail('AI_PROVIDER_MESSAGES_INVALID');
  let messageBytes = 0;
  for (const message of messages.slice(1)) {
    if (!message || typeof message !== 'object' || Array.isArray(message) ||
        !['user', 'assistant'].includes(message.role) ||
        typeof message.content !== 'string' || !message.content.trim() ||
        message.content.length > AI_MAX_REQUEST_BYTES) fail('AI_PROVIDER_MESSAGES_INVALID');
    messageBytes += Buffer.byteLength(message.content, 'utf8');
    if (messageBytes > AI_MAX_REQUEST_BYTES) fail('AI_PROVIDER_REQUEST_TOO_LARGE');
  }
  if (messages[messages.length - 1]?.role !== 'user') fail('AI_PROVIDER_MESSAGES_INVALID');
}

export async function requestOpenAiCompatible({ baseUrl, apiKey, model, messages, maxOutputTokens = AI_DEFAULT_MAX_OUTPUT_TOKENS, timeoutMs = AI_REQUEST_TIMEOUT_MS, maxResponseBytes = AI_MAX_RESPONSE_BYTES }, dependencies = {}) {
  validateChatInput({ apiKey, model, messages, maxOutputTokens });
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60_000) fail('AI_PROVIDER_TIMEOUT_INVALID');
  if (!Number.isInteger(maxResponseBytes) || maxResponseBytes < 1024 || maxResponseBytes > AI_MAX_RESPONSE_BYTES) fail('AI_PROVIDER_RESPONSE_LIMIT_INVALID');
  // Reconstruct the wire payload; never forward arbitrary message fields or tool descriptors.
  const wireMessages = messages.map(({role,content}) => ({role,content}));
  const body = JSON.stringify({ model: model.trim(), messages: wireMessages, stream: false, max_tokens: maxOutputTokens });
  if (Buffer.byteLength(body, 'utf8') > AI_MAX_REQUEST_BYTES) fail('AI_PROVIDER_REQUEST_TOO_LARGE');
  const { url, hostname, address } = await resolvePublicProviderUrl(baseUrl, { resolveDns: dependencies.resolveDns || dns.lookup });
  const endpoint = new URL(url.toString());
  endpoint.pathname = (url.pathname.replace(/\/+$/, '') + '/chat/completions').replace(/^\/\//, '/');

  const requestImpl = dependencies.requestImpl || https.request;
  const raw = await new Promise((resolve, reject) => {
    let settled = false;
    let size = 0;
    let timer;
    let req;
    const chunks = [];
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (error) reject(error);
      else resolve(value);
    };
    const options = {
      protocol: 'https:',
      hostname,
      port: 443,
      servername: hostname,
      method: 'POST',
      path: endpoint.pathname + endpoint.search,
      agent: false,
      rejectUnauthorized: true,
      lookup: pinnedLookup(hostname, address),
      headers: {
        Authorization: 'Bearer ' + apiKey.trim(),
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Accept-Encoding': 'identity',
        'Content-Length': String(Buffer.byteLength(body, 'utf8')),
      },
    };
    timer = setTimeout(() => {
      finish(new Error('AI_PROVIDER_TIMEOUT'));
      req?.destroy?.();
    }, timeoutMs);
    try {
      req = requestImpl(options, (res) => {
        const status = Number(res.statusCode || 0);
        if (status >= 300 && status < 400) {
          res.resume?.();
          finish(new Error('AI_PROVIDER_REDIRECT_BLOCKED'));
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume?.();
          finish(new Error('AI_PROVIDER_HTTP_ERROR'));
          return;
        }
        res.on('data', (chunk) => {
          const buffer = Buffer.from(chunk);
          size += buffer.length;
          if (size > maxResponseBytes) {
            finish(new Error('AI_PROVIDER_RESPONSE_TOO_LARGE'));
            req?.destroy?.();
            return;
          }
          chunks.push(buffer);
        });
        res.on('end', () => finish(null, Buffer.concat(chunks).toString('utf8')));
        res.on('error', () => finish(new Error('AI_PROVIDER_NETWORK_ERROR')));
      });
    } catch {
      finish(new Error('AI_PROVIDER_NETWORK_ERROR'));
      return;
    }
    req.on('error', () => finish(new Error('AI_PROVIDER_NETWORK_ERROR')));
    try {
      req.setTimeout?.(timeoutMs, () => {
        finish(new Error('AI_PROVIDER_TIMEOUT'));
        req.destroy?.();
      });
      req.end(body);
    } catch {
      finish(new Error('AI_PROVIDER_NETWORK_ERROR'));
    }
  });

  try { return JSON.parse(raw); } catch { fail('AI_PROVIDER_INVALID_RESPONSE'); }
}

function encryptionKey(masterKey) {
  const value = masterKey ?? process.env.AI_CONNECTOR_ENCRYPTION_KEY;
  if (Buffer.isBuffer(value)) {
    if (value.length !== 32) fail('AI_ENCRYPTION_KEY_INVALID');
    return value;
  }
  if (typeof value !== 'string' || !value) fail('AI_ENCRYPTION_NOT_CONFIGURED');
  let key;
  if (/^[a-f0-9]{64}$/i.test(value)) key = Buffer.from(value, 'hex');
  else key = Buffer.from(value, 'base64');
  if (key.length !== 32) fail('AI_ENCRYPTION_KEY_INVALID');
  return key;
}

function associatedData(userId, connectionId) {
  if (typeof userId !== 'string' || !userId || userId.length > 128 ||
      typeof connectionId !== 'string' || !connectionId || connectionId.length > 128) fail('AI_ENCRYPTION_SCOPE_INVALID');
  return Buffer.from('veyra-ai-connector:v1:' + userId + ':' + connectionId, 'utf8');
}

export function encryptApiKey(apiKey, { userId, connectionId, masterKey } = {}) {
  if (typeof apiKey !== 'string' || !apiKey.trim() || apiKey.length > 8192 || /[\u0000-\u001f\u007f]/.test(apiKey)) fail('AI_PROVIDER_CREDENTIAL_INVALID');
  const key = encryptionKey(masterKey);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(associatedData(userId, connectionId));
  const ciphertext = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()]);
  return {
    encryption_version: 1,
    api_key_ciphertext: ciphertext.toString('base64url'),
    api_key_iv: iv.toString('base64url'),
    api_key_tag: cipher.getAuthTag().toString('base64url'),
  };
}

export function decryptApiKey(record, { userId, connectionId, masterKey } = {}) {
  try {
    if (!record || record.encryption_version !== 1) fail('AI_ENCRYPTION_RECORD_INVALID');
    const key = encryptionKey(masterKey);
    const iv = Buffer.from(String(record.api_key_iv || ''), 'base64url');
    const tag = Buffer.from(String(record.api_key_tag || ''), 'base64url');
    const ciphertext = Buffer.from(String(record.api_key_ciphertext || ''), 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) fail('AI_ENCRYPTION_RECORD_INVALID');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(associatedData(userId, connectionId));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    fail('AI_ENCRYPTION_DECRYPT_FAILED');
  }
}

const SAFE_ERROR_CODES = new Set([
  'AI_PROVIDER_URL_INVALID', 'AI_PROVIDER_PORT_NOT_ALLOWED', 'AI_PROVIDER_HOST_NOT_ALLOWED',
  'AI_PROVIDER_DNS_FAILED', 'AI_PROVIDER_DNS_TIMEOUT', 'AI_PROVIDER_CREDENTIAL_INVALID', 'AI_PROVIDER_MODEL_INVALID',
  'AI_PROVIDER_MESSAGES_INVALID', 'AI_PROVIDER_OUTPUT_LIMIT_INVALID', 'AI_PROVIDER_REQUEST_TOO_LARGE', 'AI_PROVIDER_TIMEOUT_INVALID',
  'AI_PROVIDER_RESPONSE_LIMIT_INVALID', 'AI_PROVIDER_REDIRECT_BLOCKED', 'AI_PROVIDER_HTTP_ERROR',
  'AI_PROVIDER_RESPONSE_TOO_LARGE', 'AI_PROVIDER_NETWORK_ERROR', 'AI_PROVIDER_TIMEOUT',
  'AI_PROVIDER_INVALID_RESPONSE', 'AI_ENCRYPTION_NOT_CONFIGURED', 'AI_ENCRYPTION_KEY_INVALID',
  'AI_ENCRYPTION_SCOPE_INVALID', 'AI_ENCRYPTION_RECORD_INVALID', 'AI_ENCRYPTION_DECRYPT_FAILED',
]);

export function safeAiError(error) {
  const code = typeof error?.message === 'string' ? error.message : '';
  return SAFE_ERROR_CODES.has(code) ? code : 'AI_PROVIDER_ERROR';
}
