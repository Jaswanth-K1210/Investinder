import { z } from 'zod';

export const idSchema = z.uuid();
export const isoDateSchema = z.iso.datetime();
/** A calendar day in the startup's own time zone, such as 2026-12-23. */
export const localDaySchema = z.iso.date();

export const TAGS = [
  'milestone',
  'setback',
  'pivot',
  'traction',
  'team',
  'product',
  'finance',
] as const;
export const tagSchema = z.enum(TAGS);
export type Tag = z.infer<typeof tagSchema>;

export const SECTORS = [
  'agritech',
  'climate',
  'consumer',
  'deeptech',
  'edtech',
  'fintech',
  'healthtech',
  'logistics',
  'media',
  'saas',
  'other',
] as const;
export const sectorSchema = z.enum(SECTORS);
export type Sector = z.infer<typeof sectorSchema>;
export const sectorLabel: Record<Sector, string> = {
  agritech: 'Agritech',
  climate: 'Climate',
  consumer: 'Consumer',
  deeptech: 'Deep tech',
  edtech: 'Edtech',
  fintech: 'Fintech',
  healthtech: 'Healthtech',
  logistics: 'Logistics',
  media: 'Media',
  saas: 'SaaS',
  other: 'Other',
};

/** Progress of the product. Never a funding round: plan.md sections 3 and 9. */
export const STAGES = ['idea', 'prototype', 'launched', 'growing'] as const;
export const stageSchema = z.enum(STAGES);
export type Stage = z.infer<typeof stageSchema>;
export const stageLabel: Record<Stage, string> = {
  idea: 'Idea',
  prototype: 'Prototype',
  launched: 'Launched',
  growing: 'Growing',
};

export function pageOf<Item extends z.ZodType>(item: Item) {
  return z.object({ items: z.array(item), nextCursor: z.string().nullable() });
}
export interface Page<Item> {
  items: Item[];
  nextCursor: string | null;
}

export const DISCLAIMER =
  'Content is for informational purposes only. Investinder does not facilitate investment transactions. This is not an offer of securities.';
