// Review this inventory when the SFWork release adds or removes a package.
// Only product packages are selected or exposed by the default personal Profile.
export const PRODUCT_PACKAGES = Object.freeze([
  'sfwork-plugin-connectors',
  'sfwork-plugin-experts',
  'sfwork-plugin-library',
  'sfwork-plugin-projects',
  'sfwork-plugin-skills',
  'sfwork-plugin-workbenches',
])

// External enterprise packages: installed explicitly, never included in the base installer.
export const ENTERPRISE_PACKAGES = Object.freeze([
  'sfwork-provider-identity-enterprise',
  'sfwork-plugin-enterprise-collaboration',
  'sfwork-enterprise-connection',
])

// Keep the already shipped community catalog integrations on the same Profile.
export const CATALOG_PACKAGES = Object.freeze({
  '@cocofhu/skillhub': '0.2.16',
  dshmarket: '1.66.8',
})

export const RELEASE_PACKAGES = Object.freeze([
  'sfwork-contracts',
  'sfwork-ui',
  'sfwork-provider-identity-local',
  'sfwork-provider-browser-session',
  'sfwork-plugin-audit',
  'sfwork-plugin-access',
  'sfwork-plugin-skills',
  'sfwork-plugin-experts',
  'sfwork-plugin-connectors',
  'sfwork-plugin-library',
  'sfwork-bundle',
  'sfwork-plugin-projects',
  'sfwork-plugin-workbenches',
])

export const PACKAGE_DIRECTORIES = Object.freeze({
  'sfwork-contracts': '../../packages/contracts',
  'sfwork-ui': '../../packages/ui',
  'sfwork-provider-identity-local': '../../packages/providers/identity-local',
  'sfwork-provider-browser-session': '../../packages/providers/browser-session',
  'sfwork-plugin-audit': '../../packages/plugins/audit',
  'sfwork-plugin-access': '../../packages/plugins/access',
  'sfwork-plugin-skills': '../../packages/plugins/skills',
  'sfwork-plugin-experts': '../../packages/plugins/experts',
  'sfwork-plugin-connectors': '../../packages/plugins/connectors',
  'sfwork-plugin-library': '../../packages/plugins/library',
  'sfwork-bundle': '../../packages/bundle',
  'sfwork-plugin-projects': '../../packages/plugins/projects',
  'sfwork-plugin-workbenches': '../../packages/plugins/workbenches',
  'sfwork-provider-identity-enterprise': '../../packages/providers/identity-enterprise',
  'sfwork-plugin-enterprise-collaboration': '../../packages/plugins/enterprise-collaboration',
})
