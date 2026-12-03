import { createSupabase, createSupabaseStorage } from '../supabase-db.js';

const TABLES = [
  ['content', 'id'],
  ['site_places', 'visit_date'],
  ['artist_milestones', 'id'],
  ['artist_campaigns', 'id'],
  ['artist_metrics', 'id'],
  ['settings', 'key'],
  ['studio_library', 'id'],
  ['release_metadata', 'content_id'],
  ['site_visits', 'visit_date'],
  ['studio_activity', 'id'],
  ['tickets', 'id'],
  ['admin_sessions', 'token_hash'],
  ['youtube_oauth', 'id'],
  ['youtube_oauth_states', 'state']
];

export async function runAdminDiagnostics(env) {
  const supabase = createSupabase(env);
  const counts = {};
  const checks = {};
  const errors = {};

  await Promise.all(TABLES.map(async ([table, primaryKey]) => {
    try {
      counts[table] = await supabase.count(table, 'select=' + primaryKey);
      checks[table] = true;
    } catch (error) {
      counts[table] = null;
      checks[table] = false;
      errors[table] = [error?.status ? 'HTTP ' + error.status : '', error?.code || '', error?.message || 'Unknown database error'].filter(Boolean).join(' · ').slice(0, 300);
      console.error('Supabase diagnostics table check failed:', table, errors[table]);
    }
  }));

  const probeId = 'diagnostic-' + crypto.randomUUID();
  let writeProbe = false;
  let probeError = '';

  try {
    await supabase.insert('studio_activity', {
      action: 'diagnostic_probe',
      entity: 'system',
      entity_id: probeId,
      detail: 'Temporary Supabase write/read/delete probe'
    }, { returning: false });

    const rows = await supabase.select(
      'studio_activity',
      'select=id&action=eq.diagnostic_probe&entity_id=eq.' + encodeURIComponent(probeId) + '&limit=1'
    );
    writeProbe = Array.isArray(rows) && rows.length === 1;
    if (!writeProbe) probeError = 'The temporary row could not be read back.';
  } catch (error) {
    probeError = String(error?.message || 'Supabase write/read probe failed').slice(0, 240);
  } finally {
    try {
      await supabase.remove(
        'studio_activity',
        'action=eq.diagnostic_probe&entity_id=eq.' + encodeURIComponent(probeId),
        { returning: false }
      );
    } catch (error) {
      probeError = [probeError, 'Temporary probe cleanup failed: ' + String(error?.message || error).slice(0, 160)]
        .filter(Boolean).join(' · ');
      console.error('Supabase diagnostics probe cleanup failed:', error?.message || error);
    }
  }

  const storage = createSupabaseStorage(env);
  const storageProbeKey = 'diagnostics/' + crypto.randomUUID() + '.txt';
  let storageProbe = false;
  let storageError = '';
  try {
    await storage.upload(storageProbeKey, 'LuKa storage diagnostic', { contentType: 'text/plain', upsert: false });
    const downloaded = await storage.download(storageProbeKey);
    storageProbe = downloaded.ok && (await downloaded.text()) === 'LuKa storage diagnostic';
    if (!storageProbe) storageError = 'Storage object did not match the uploaded probe.';
  } catch (error) {
    storageError = String(error?.message || 'Supabase Storage probe failed').slice(0, 240);
  } finally {
    try { await storage.remove(storageProbeKey); }
    catch (error) {
      storageError = [storageError, 'Storage probe cleanup failed: ' + String(error?.message || error).slice(0, 160)].filter(Boolean).join(' · ');
      console.error('Supabase Storage diagnostics cleanup failed:', error?.message || error);
    }
  }

  // Outside services the server relies on: is each key set, and does it work?
  const services = {};
  if (env.GITHUB_DISPATCH_TOKEN) {
    try {
      const res = await fetch('https://api.github.com/repos/' + (env.GITHUB_REPO || 'f7ly/luka-website') + '/actions/workflows/pull-audio.yml', {
        headers: { authorization: 'Bearer ' + env.GITHUB_DISPATCH_TOKEN, accept: 'application/vnd.github+json', 'user-agent': 'luka-studio' },
      });
      services.audioPuller = { set: true, ok: res.ok, detail: res.ok ? '' : 'GitHub HTTP ' + res.status };
    } catch (error) {
      services.audioPuller = { set: true, ok: false, detail: String(error?.message || error).slice(0, 160) };
    }
  } else services.audioPuller = { set: false, ok: false, detail: '' };
  services.supportAi = { set: Boolean(env.ANTHROPIC_API_KEY || env.XAI_API_KEY), ok: Boolean(env.ANTHROPIC_API_KEY || env.XAI_API_KEY), detail: env.ANTHROPIC_API_KEY ? 'Claude' : env.XAI_API_KEY ? 'Grok' : '' };

  return {
    services,
    ok: Object.values(checks).every(Boolean) && writeProbe && !probeError && storageProbe && !storageError,
    provider: 'supabase',
    activeDatabase: 'Supabase',
    checkedAt: new Date().toISOString(),
    counts,
    checks,
    errors,
    writeProbe,
    probeError,
    storageProbe,
    storageError
  };
}
