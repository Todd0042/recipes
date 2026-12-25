interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = unknown>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB?: D1Database;
}

interface AlterationRow {
  id: string;
  slug: string;
  title: string;
  author: string;
  created_at: string;
  color: string;
  tried_count: number;
  agreed_public_free: number;
  license: string;
  changes_json: string;
}

const VALID_COLORS = new Set(['fuchsia', 'sky', 'orange', 'violet', 'rose', 'teal']);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export async function onRequestGet(context: { request: Request; env: Env }): Promise<Response> {
  const url = new URL(context.request.url);
  const slug = url.searchParams.get('slug')?.trim();
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    return jsonResponse({ error: 'Valid slug query parameter is required.' }, 400);
  }

  if (!context.env.DB) {
    return jsonResponse([]);
  }

  const { results } = await context.env.DB.prepare(
    `SELECT id, slug, title, author, created_at, color, tried_count, agreed_public_free, license, changes_json
     FROM alterations
     WHERE slug = ? AND agreed_public_free = 1
     ORDER BY tried_count DESC, created_at DESC`,
  )
    .bind(slug)
    .all<AlterationRow>();

  const payload = results.map((row) => ({
    id: row.id,
    title: row.title,
    author: row.author,
    created_at: row.created_at,
    color: VALID_COLORS.has(row.color) ? row.color : 'fuchsia',
    tried_count: row.tried_count ?? 0,
    agreed_public_free: true as const,
    license: 'CC0-1.0' as const,
    changes: JSON.parse(row.changes_json),
  }));

  return jsonResponse(payload);
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  if (!context.env.DB) {
    return jsonResponse({ error: 'D1 database binding "DB" is not configured.' }, 503);
  }

  let body: Record<string, unknown>;
  try {
    body = await context.request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400);
  }

  // Handle "Tried this & it worked" increment
  if (body.action === 'tried') {
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
    if (!id || !slug) {
      return jsonResponse({ error: 'Missing id or slug.' }, 400);
    }
    await context.env.DB.prepare(
      `UPDATE alterations SET tried_count = tried_count + 1 WHERE id = ? AND slug = ?`,
    )
      .bind(id, slug)
      .run();
    return jsonResponse({ ok: true });
  }

  const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
  const alt = body.alteration as Record<string, unknown> | undefined;

  if (!slug || !/^[a-z0-9-]+$/.test(slug) || !alt || typeof alt !== 'object') {
    return jsonResponse({ error: 'Invalid slug or alteration payload.' }, 400);
  }

  if (alt.agreed_public_free !== true) {
    return jsonResponse(
      { error: 'Contributor must agree to public, free-of-charge licensing (agreed_public_free: true).' },
      400,
    );
  }

  const id = typeof alt.id === 'string' && alt.id.trim() ? alt.id.trim() : `alt-${Date.now().toString(36)}`;
  const title = typeof alt.title === 'string' && alt.title.trim() ? alt.title.trim().slice(0, 140) : '';
  const author =
    typeof alt.author === 'string' && alt.author.trim() ? alt.author.trim().slice(0, 60) : 'Anonymous';
  const createdAt =
    typeof alt.created_at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(alt.created_at)
      ? alt.created_at
      : new Date().toISOString().slice(0, 10);
  const color = typeof alt.color === 'string' && VALID_COLORS.has(alt.color) ? alt.color : 'fuchsia';
  const changes = Array.isArray(alt.changes) ? alt.changes : [];

  if (!title || changes.length === 0 || changes.length > 50) {
    return jsonResponse({ error: 'Alteration requires a title and 1–50 changes.' }, 400);
  }

  await context.env.DB.prepare(
    `INSERT INTO alterations (id, slug, title, author, created_at, color, tried_count, agreed_public_free, license, changes_json)
     VALUES (?, ?, ?, ?, ?, ?, 0, 1, 'CC0-1.0', ?)`,
  )
    .bind(id, slug, title, author, createdAt, color, JSON.stringify(changes))
    .run();

  return jsonResponse({ ok: true, id }, 201);
}
