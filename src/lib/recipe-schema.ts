import { z } from 'zod';

export const uiHintSchema = z.object({
  collapsible: z.boolean().default(true),
  default_expanded: z.boolean().default(true),
});

export const ingredientSchema = z.object({
  raw: z.string().min(1),
  quantity: z.number().positive().optional(),
  unit: z.string().min(1).optional(),
  item: z.string().min(1),
  note: z.string().min(1).optional(),
  from_part: z.number().int().positive().optional(),
});

export const instructionSchema = z.object({
  step: z.number().int().positive(),
  text: z.string().min(1),
  important: z.boolean().optional(),
  feeds_part: z.number().int().positive().optional(),
});

export const wasteNothingItemSchema = z.object({
  leftover: z.string().min(1),
  feeds_part: z.number().int().positive().optional(),
  target_title: z.string().min(1).optional(),
  action: z.string().min(1),
  reusable_in_recipes: z.array(z.string().min(1)).optional(),
});

export const wasteNothingBlockSchema = z.object({
  ui: uiHintSchema.default({ collapsible: true, default_expanded: false }),
  header: z.string().min(1).default('WASTE NOTHING'),
  items: z.array(wasteNothingItemSchema).min(1),
});

export const recipePartSchema = z.object({
  part: z.number().int().positive(),
  id: z.string().min(1),
  title: z.string().min(1),
  ui: uiHintSchema.default({ collapsible: true, default_expanded: true }),
  ingredients: z.array(ingredientSchema).min(1),
  instructions: z.array(instructionSchema).min(1),
  waste_nothing: wasteNothingBlockSchema.optional(),
});

export const platingSchema = z.object({
  ui: uiHintSchema.default({ collapsible: true, default_expanded: true }),
  center: z.string().min(1),
  sides: z
    .array(
      z.object({
        position: z.string().min(1),
        item: z.string().min(1),
      }),
    )
    .default([]),
});

export const experimentNoteSchema = z.object({
  category: z.string().min(1),
  note: z.string().min(1),
});

export const thingsToTrySchema = z.object({
  ui: uiHintSchema.default({ collapsible: true, default_expanded: false }),
  notes: z.array(experimentNoteSchema).default([]),
});

export const alterationChangeSchema = z.object({
  part: z.number().int().positive(),
  target_type: z.enum(['ingredient', 'instruction']),
  index: z.number().int().nonnegative(),
  find: z.string().optional(),
  replacement: z.string().min(1),
  note: z.string().optional(),
});

export const recipeAlterationSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  author: z.string().min(1).default('Anonymous'),
  created_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  color: z.enum(['fuchsia', 'sky', 'orange', 'violet', 'rose', 'teal']).optional(),
  tried_count: z.number().int().nonnegative().default(0),
  agreed_public_free: z.literal(true),
  license: z.literal('CC0-1.0').default('CC0-1.0'),
  changes: z.array(alterationChangeSchema).min(1),
});

export const classificationSchema = z.object({
  course: z.array(z.string().min(1)).default([]),
  proteins: z.array(z.string().min(1)).default([]),
  key_ingredients: z.array(z.string().min(1)).default([]),
  equipment: z.array(z.string().min(1)).default([]),
  methods: z.array(z.string().min(1)).default([]),
  flavor_profile: z.array(z.string().min(1)).default([]),
  dietary: z.array(z.string().min(1)).default([]),
  active_minutes: z.number().nonnegative().optional(),
  total_minutes: z.number().nonnegative().optional(),
  difficulty: z.enum(['Easy', 'Intermediate', 'Project']),
  servings: z.union([z.string().min(1), z.number().positive()]).optional(),
  multi_part: z.boolean().default(false),
  has_experiment_notes: z.boolean().default(false),
});

export const submissionRightsSchema = z.object({
  author: z.string().min(1).default('Anonymous'),
  agreed_open_free: z.literal(true),
  no_copyright_trademark: z.literal(true),
  license: z.literal('CC0-1.0').default('CC0-1.0'),
});

export const FORBIDDEN_IP_REGEX = /(\u00a9|\u00ae|\u2122|\(c\)|\(r\)|\(tm\)|all rights reserved)/i;

export const footnotesSchema = z.object({
  title: z.string().min(1),
  ui: uiHintSchema.default({ collapsible: true, default_expanded: true }),
  notes: z
    .array(
      z.object({
        label: z.string().min(1),
        text: z.string().min(1),
      }),
    )
    .min(1),
});

export const RESERVED_SLUGS = new Set([
  'pantry',
  'waste-nothing',
  'shopping-list',
  'submit',
  'import',
  'community-recipe',
  'api',
  'feed',
  'recipes-index',
  'recipes-full',
  'recipes',
]);

export const recipeSchema = z.object({
  schema_version: z.string().min(1),
  slug: z
    .string()
    .regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens')
    .refine((s) => !RESERVED_SLUGS.has(s), 'Slug uses a reserved application route'),
  title: z.string().min(1),
  summary: z.string().min(1),
  date_added: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'date_added must be YYYY-MM-DD'),
  updated_at: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  submission: submissionRightsSchema.optional(),
  classification: classificationSchema,
  parts: z.array(recipePartSchema).min(1),
  plating: platingSchema.optional(),
  things_to_try_next_time: thingsToTrySchema.optional(),
  footnotes: footnotesSchema.optional(),
  alterations: z.array(recipeAlterationSchema).default([]),
});

export type Recipe = z.infer<typeof recipeSchema>;
export type RecipePart = z.infer<typeof recipePartSchema>;
export type RecipeIngredient = z.infer<typeof ingredientSchema>;
export type WasteNothingBlock = z.infer<typeof wasteNothingBlockSchema>;
export type WasteNothingItem = z.infer<typeof wasteNothingItemSchema>;
export type AlterationChange = z.infer<typeof alterationChangeSchema>;
export type RecipeAlteration = z.infer<typeof recipeAlterationSchema>;

export interface RecipeIndexEntry {
  slug: string;
  title: string;
  summary: string;
  date_added: string;
  updated_at?: string;
  source?: 'static' | 'community' | 'local';
  classification: Recipe['classification'];
  ingredient_count: number;
  part_count: number;
  waste_nothing_count: number;
  all_ingredients: string[];
  match_ingredients: string[];
  search_text: string;
}

export interface WasteNothingBridgeEntry {
  recipe_slug: string;
  recipe_title: string;
  source_part: number;
  source_part_title: string;
  header: string;
  leftover: string;
  feeds_part?: number;
  target_title?: string;
  action: string;
  reusable_in_recipes: string[];
}
