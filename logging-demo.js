// Structured logging demo: every log line is one JSON object.
// In production this is what Pino/Winston produce; here we do it by hand
// so you can see exactly what a structured log line is.

function log(level, service, msg, fields = {}) {
  const line = {
    time: new Date().toISOString(),
    level,
    service,
    msg,
    ...fields,
  };
  console.log(JSON.stringify(line));
}

// Two payments flowing through the system at the same time.
// Their log lines interleave, but correlationId keeps each story separate.
const a = { correlationId: 'corr-aaa', paymentId: 'pay_1', userId: 'user_1' };
const b = { correlationId: 'corr-bbb', paymentId: 'pay_2', userId: 'user_2' };

log('info', 'api', 'payment request received', { ...a, amount: '40000' });
log('info', 'api', 'payment request received', { ...b, amount: '80000' });
log('info', 'api', 'payment queued', a);
log('info', 'api', 'payment queued', b);
log('info', 'worker', 'processing payment', { ...a, attempt: 1 });
log('info', 'worker', 'processing payment', { ...b, attempt: 1 });
log('warn', 'worker', 'insufficient funds', { ...b, balance: '50000' });
log('info', 'worker', 'payment succeeded', { ...a, amount: '40000' });
log('error', 'worker', 'payment failed', { ...b, reason: 'INSUFFICIENT_FUNDS' });
