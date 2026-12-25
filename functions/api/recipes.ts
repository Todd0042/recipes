interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = unknown>(): Promise<{ results: T[] }>;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB?: D1Database;
}

interface SubmittedRecipeRow {
  slug: string;
  title: string;
  author: string;
  date_added: string;
  agreed_open_free: number;
  no_copyright_trademark: number;
  license: string;
  recipe_json: string;
}

const FORBIDDEN_IP_REGEX = /(\u00a9|\u00ae|\u2122|\(c\)|\(r\)|\(tm\)|all rights reserved)/i;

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

  if (!context.env.DB) {
    return jsonResponse(slug ? null : []);
  }

  if (slug) {
    if (!/^[a-z0-9-]+$/.test(slug)) {
      return jsonResponse({ error: 'Invalid slug parameter.' }, 400);
    }
    const row = await context.env.DB.prepare(
      `SELECT recipe_json FROM submitted_recipes
       WHERE slug = ? AND agreed_open_free = 1 AND no_copyright_trademark = 1`,
    )
      .bind(slug)
      .first<{ recipe_json: string }>();

    if (!row) {
      return jsonResponse({ error: 'Recipe not found.' }, 404);
    }
    return jsonResponse(JSON.parse(row.recipe_json));
  }

  const { results } = await context.env.DB.prepare(
    `SELECT recipe_json FROM submitted_recipes
     WHERE agreed_open_free = 1 AND no_copyright_trademark = 1
     ORDER BY date_added DESC`,
  ).all<SubmittedRecipeRow>();

  return jsonResponse(results.map((r) => JSON.parse(r.recipe_json)));
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  if (!context.env.DB) {
    return jsonResponse({ error: 'D1 database binding "DB" is not configured.' }, 503);
  }

  let rawBody: string;
  try {
    rawBody = await context.request.text();
  } catch {
    return jsonResponse({ error: 'Failed to read request body.' }, 400);
  }

  if (rawBody.length > 200_000) {
    return jsonResponse({ error: 'Submission payload exceeds 200KB limit.' }, 413);
  }

  if (FORBIDDEN_IP_REGEX.test(rawBody)) {
    return jsonResponse(
      {
        error:
          'Copyrighted or trademarked material (©, ®, ™, or "All Rights Reserved") is not permitted. Submissions must be 100% open and free.',
      },
      400,
    );
  }

  let recipe: Record<string, unknown>;
  try {
    recipe = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload.' }, 400);
  }

  const submission = recipe.submission as Record<string, unknown> | undefined;
  if (
    !submission ||
    submission.agreed_open_free !== true ||
    submission.no_copyright_trademark !== true
  ) {
    return jsonResponse(
      {
        error:
          'You must accept both open-domain agreements (free/public availability and no copyright or trademark claims).',
      },
      400,
    );
  }

  const baseSlug = typeof recipe.slug === 'string' ? recipe.slug.trim() : '';
  const title = typeof recipe.title === 'string' ? recipe.title.trim() : '';
  const summary = typeof recipe.summary === 'string' ? recipe.summary.trim() : '';
  const parts = Array.isArray(recipe.parts) ? recipe.parts : [];

  if (!baseSlug || !/^[a-z0-9-]+$/.test(baseSlug) || !title || !summary || parts.length === 0) {
    return jsonResponse(
      { error: 'Recipe requires valid slug, title, summary, and at least one part.' },
      400,
    );
  }

  const existing = await context.env.DB.prepare(
    `SELECT slug FROM submitted_recipes WHERE slug = ?`,
  )
    .bind(baseSlug)
    .first<{ slug: string }>();

  const finalSlug = existing ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug;
  const author =
    typeof submission.author === 'string' && submission.author.trim()
      ? submission.author.trim().slice(0, 60)
      : 'Anonymous';
  const dateAdded =
    typeof recipe.date_added === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(recipe.date_added)
      ? recipe.date_added
      : new Date().toISOString().slice(0, 10);

  const normalizedRecipe = {
    ...recipe,
    slug: finalSlug,
    date_added: dateAdded,
    submission: {
      author,
      agreed_open_free: true,
      no_copyright_trademark: true,
      license: 'CC0-1.0',
    },
  };

  await context.env.DB.prepare(
    `INSERT INTO submitted_recipes (slug, title, author, date_added, agreed_open_free, no_copyright_trademark, license, recipe_json)
     VALUES (?, ?, ?, ?, 1, 1, 'CC0-1.0', ?)`,
  )
    .bind(finalSlug, title, author, dateAdded, JSON.stringify(normalizedRecipe))
    .run();

  return jsonResponse({ ok: true, slug: finalSlug, recipe: normalizedRecipe }, 201);
}
