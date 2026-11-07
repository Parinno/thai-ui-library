import { notFound } from 'next/navigation';
import { isKind, type Kind } from './product-kinds';

// A Kind in the address that is not Website, Web App or Mobile App is a missing page.
export function kindOrNotFound(value: string): Kind {
  if (!isKind(value)) notFound();
  return value;
}
