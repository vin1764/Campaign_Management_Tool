// Strict validation of tool-call arguments against the (small) JSON-Schema subset our tools use.
// Errors go back to the model as a tool result so it can correct itself; tools never run on bad input.

export interface JSONSchema {
  type?: 'object' | 'string' | 'number' | 'integer' | 'boolean' | 'array';
  description?: string;
  properties?: Record<string, JSONSchema>;
  required?: string[];
  additionalProperties?: boolean;
  enum?: (string | number)[];
  items?: JSONSchema;
  minimum?: number;
  maximum?: number;
  maxLength?: number;
  maxItems?: number;
}

export function validateArgs(schema: JSONSchema, value: unknown, path = 'args'): string[] {
  const errs: string[] = [];
  const t = schema.type;
  if (t === 'object') {
    if (value == null || typeof value !== 'object' || Array.isArray(value)) return [`${path} must be an object`];
    const o = value as Record<string, unknown>;
    for (const r of schema.required ?? []) if (o[r] === undefined || o[r] === null) errs.push(`${path}.${r} is required`);
    for (const [k, v] of Object.entries(o)) {
      const sub = schema.properties?.[k];
      if (!sub) { if (schema.additionalProperties === false) errs.push(`${path}.${k} is not an allowed argument (allowed: ${Object.keys(schema.properties ?? {}).join(', ') || 'none'})`); continue; }
      if (v === undefined || v === null) continue;
      errs.push(...validateArgs(sub, v, `${path}.${k}`));
    }
    return errs;
  }
  if (t === 'array') {
    if (!Array.isArray(value)) return [`${path} must be an array`];
    if (schema.maxItems != null && value.length > schema.maxItems) errs.push(`${path} has more than ${schema.maxItems} items`);
    value.forEach((v, i) => { if (schema.items) errs.push(...validateArgs(schema.items, v, `${path}[${i}]`)); });
    return errs;
  }
  if (t === 'string') {
    if (typeof value !== 'string') return [`${path} must be a string`];
    if (schema.maxLength != null && value.length > schema.maxLength) errs.push(`${path} is longer than ${schema.maxLength} characters`);
  } else if (t === 'number' || t === 'integer') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return [`${path} must be a number`];
    if (t === 'integer' && !Number.isInteger(value)) errs.push(`${path} must be a whole number`);
    if (schema.minimum != null && value < schema.minimum) errs.push(`${path} must be ≥ ${schema.minimum}`);
    if (schema.maximum != null && value > schema.maximum) errs.push(`${path} must be ≤ ${schema.maximum}`);
  } else if (t === 'boolean') {
    if (typeof value !== 'boolean') return [`${path} must be true or false`];
  }
  if (schema.enum && !schema.enum.includes(value as string | number)) errs.push(`${path} must be one of: ${schema.enum.join(', ')}`);
  return errs;
}
