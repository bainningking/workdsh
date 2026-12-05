import * as React from 'react';
import { LogoMark } from 'sfwork-ui';

export function BrandName() {
  return <span data-testid="sfwork-brand">SFWork</span>;
}

export function BrandMark() {
  return <LogoMark size={22} />;
}

export function DiagnosticsMark() {
  return <span aria-hidden>W</span>;
}
