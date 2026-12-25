import fs from 'node:fs';
import path from 'node:path';
import { recipeSchema } from '../src/lib/recipe-schema.ts';

const recipesDir = path.resolve(process.cwd(), 'recipes');

if (!fs.existsSync(recipesDir)) {
  console.error(`Missing recipes directory: ${recipesDir}`);
  process.exit(1);
}

const files = fs
  .readdirSync(recipesDir)
  .filter((f) => f.endsWith('.json'))
  .sort();

if (files.length === 0) {
  console.error('No recipe .json files found in recipes/.');
  process.exit(1);
}

const slugs = new Set<string>();
let failed = false;

for (const file of files) {
  const fullPath = path.join(recipesDir, file);
  try {
    const raw = fs.readFileSync(fullPath, 'utf-8');
    const json = JSON.parse(raw);
    const parsed = recipeSchema.parse(json);

    if (slugs.has(parsed.slug)) {
      throw new Error(`Duplicate slug "${parsed.slug}"`);
    }
    slugs.add(parsed.slug);

    const expectedFilename = `${parsed.slug}.json`;
    if (file !== expectedFilename) {
      throw new Error(`Filename "${file}" must match slug "${expectedFilename}"`);
    }

    console.log(`✓ ${file} (${parsed.parts.length} parts)`);
  } catch (err) {
    failed = true;
    console.error(`✗ ${file}:`, err instanceof Error ? err.message : err);
  }
}

if (failed) {
  process.exit(1);
}

console.log(`Validated ${files.length} recipe file(s).`);
