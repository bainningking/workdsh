/** Host-only authenticated enterprise transport. Never exposes backend or bridge credentials. */
export interface EnterpriseRequest {
  plugin: string;
  operation: string;
  method: 'GET' | 'POST';
  body?: unknown;
  signal?: AbortSignal;
}
export interface EnterpriseService {
  identity(signal?: AbortSignal): Promise<{ memberId: string; organizationId: string }>;
  request<T = unknown>(request: EnterpriseRequest): Promise<T>;
  /** Organization-assigned skills, experts and connectors materialized on this device. */
  resources(signal?: AbortSignal): Promise<EnterpriseResourceStatus>;
}
/** Fixed extension namespace; arbitrary URLs, query strings and administrative routes are forbidden. */
export function enterpriseExtensionPath(plugin: string, operation: string): string {
  const identifier = /^[a-z][a-z0-9-]{0,63}$/;
  if (!identifier.test(plugin) || !identifier.test(operation)) throw new Error('Invalid enterprise extension operation');
  return `/api/extensions/${plugin}/${operation}`;
}

/** One organization-assigned asset as delivered to a member device. */
export interface EnterpriseResourceAsset {
  assetId: string;
  kind: 'SKILL' | 'EXPERT' | 'CONNECTOR';
  name: string;
  version: string;
  policy: 'REQUIRED' | 'OPTIONAL' | 'BLOCKED';
  scope: 'ORGANIZATION' | 'DEPARTMENT' | 'MEMBER';
  checksum: string;
  manifest: string;
  payload: string;
}

/** Effective bundle: the member's resolved policy for every assigned asset. */
export interface EnterpriseResourceBundle {
  revision: number;
  assets: EnterpriseResourceAsset[];
}

/** Local materialization result for one asset, independent of how it is consumed. */
export interface EnterpriseResourceState {
  assetId: string;
  name: string;
  kind: EnterpriseResourceAsset['kind'];
  version: string;
  policy: EnterpriseResourceAsset['policy'];
  state: 'INSTALLED' | 'BLOCKED' | 'REMOVED' | 'FAILED';
  path: string | null;
  error: string | null;
}

export interface EnterpriseResourceStatus {
  revision: number;
  syncedAt: number | null;
  error: string | null;
  assets: EnterpriseResourceState[];
}
