// Emails info@blink-led.com when a community panel/processor is submitted or updated.
// Triggered by Supabase Database Webhooks (INSERT + UPDATE) on community_panels and community_processors.
// Secrets: RESEND_API_KEY, WEBHOOK_SECRET (sent by the webhook as the x-webhook-secret header).

const NOTIFY_TO = 'info@blink-led.com';
const NOTIFY_FROM = 'Blink <noreply@blink-led.com>';

function escapeHtml(value: unknown): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

// Nested objects (half_spec, floor_frames) become one row per value, e.g. "half_spec.res_y".
function flattenSpecs(obj: Record<string, unknown>, prefix = ''): [string, unknown][] {
  return Object.keys(obj).sort().flatMap((k) => {
    const name = prefix ? `${prefix}.${k}` : k;
    const value = obj[k];
    if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length) {
      return flattenSpecs(value as Record<string, unknown>, name);
    }
    return [[name, value] as [string, unknown]];
  });
}

async function getSubmitterEmail(userId: string): Promise<string | null> {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey || !userId) return null;

  const res = await fetch(`${url}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  if (!res.ok) return null;
  const user = await res.json();
  return user?.email || null;
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) {
    return new Response('Unauthorized', { status: 401 });
  }

  const payload = await req.json();
  const { type, table, record, old_record } = payload;

  const isPanel = table === 'community_panels';
  const isProcessor = table === 'community_processors';
  if (!record || (!isPanel && !isProcessor)) {
    return new Response('Ignored', { status: 200 });
  }

  // Only the submitter's own edits bump update_count; approvals, rejections
  // and download counts also UPDATE the row and must not send an email.
  if (type === 'UPDATE') {
    const newCount = Number(record.update_count) || 0;
    const oldCount = Number(old_record?.update_count) || 0;
    if (newCount <= oldCount) return new Response('Ignored', { status: 200 });
  } else if (type !== 'INSERT') {
    return new Response('Ignored', { status: 200 });
  }

  const kind = isPanel ? 'Panel' : 'Processor';
  const itemKey = isPanel ? record.panel_key : record.processor_key;
  const data = (isPanel ? record.panel_data : record.processor_data) || {};
  const itemName = [data.brand, data.name].filter(Boolean).join(' ') || itemKey;
  const action = type === 'INSERT' ? 'New submission' : `Updated (update #${record.update_count})`;

  const submitterEmail = await getSubmitterEmail(record.submitted_by);

  const rows = flattenSpecs(data)
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#666;">${escapeHtml(k)}</td><td style="padding:4px 0;">${escapeHtml(formatValue(v))}</td></tr>`)
    .join('');

  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body>
    <h2 style="margin:0 0 8px;">${escapeHtml(action)}: ${escapeHtml(kind)}: ${escapeHtml(itemName)}</h2>
    <p style="margin:0 0 4px;"><strong>Submitted by:</strong> ${escapeHtml(submitterEmail || 'unknown')} (${escapeHtml(record.submitted_by || '')})</p>
    <p style="margin:0 0 4px;"><strong>Key:</strong> ${escapeHtml(itemKey || '')}</p>
    <p style="margin:0 0 16px;"><strong>Status:</strong> ${escapeHtml(record.status || '')}</p>
    <table style="border-collapse:collapse;font-family:monospace;font-size:13px;">${rows}</table>
    <p style="margin:16px 0 0;color:#666;">Review it in B.L.I.N.K.: Menu → Manage Items → Community.</p>
  </body></html>`;

  const email: Record<string, unknown> = {
    from: NOTIFY_FROM,
    to: [NOTIFY_TO],
    subject: `[B.L.I.N.K.] ${action}: ${kind}: ${itemName}`,
    html,
  };
  if (submitterEmail) email.reply_to = submitterEmail;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(email),
  });

  if (!res.ok) {
    const detail = await res.text();
    console.error('Resend error:', res.status, detail);
    return new Response('Email failed', { status: 502 });
  }

  return new Response('Sent', { status: 200 });
});
