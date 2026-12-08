/**
 * Product shell cleanup for the enterprise build.
 *
 * The sidebar menu, settings dialog and skillhub plaza are compiled into
 * third-party packages we do not vendor, so their entry points are removed at
 * the shell level: the plaza trigger (which duplicates the plugin market), the
 * consumer login/feedback items, the "open config file" action, and the
 * upstream hero branding.
 */
const HIDDEN_LABELS = ['登录', '意见反馈', '打开配置文件', '插件广场'];
const ENTERPRISE_PLUGINS = ['sfwork-provider-identity-enterprise', 'sfwork-plugin-enterprise-collaboration', 'sfwork-enterprise-connection'];
const START_DIALOG_TEXTS = ['开始使用', '登录 DeepSeek 账号'];
const BRAND_REPLACEMENTS: Array<[string, string]> = [['探索未至之境', 'SFWork'], ['预览版', '']];

const css = `
.sh-plaza-wrap{display:none!important}
.pXSMma_fishHitbox{display:none!important}
`;

function hideByLabel(root: ParentNode): void {
  for (const element of root.querySelectorAll<HTMLElement>('button, a, [role="menuitem"], [role="button"], [role="tab"], li')) {
    const label = (element.textContent ?? '').trim();
    if (!label || label.length > 12) continue;
    if (HIDDEN_LABELS.some(hidden => label === hidden || label.startsWith(hidden + ' ') || label.startsWith(hidden + 'Ctrl'))) {
      element.style.display = 'none';
      element.setAttribute('aria-hidden', 'true');
    }
  }
}

function rebrand(root: ParentNode): void {
  const walker = document.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT);
  let node: Node | null
  while ((node = walker.nextNode()) !== null) {
    const value = node.nodeValue ?? ''
    for (const [from, to] of BRAND_REPLACEMENTS) {
      if (!value.includes(from)) continue
      const trimmed = value.trim()
      if (to === '') {
        const element = node.parentElement
        if (element && element.textContent?.trim() === from) element.style.display = 'none'
        continue
      }
      node.nodeValue = trimmed === from ? to : value.replaceAll(from, to)
    }
  }
}

function hideStartDialog(root: ParentNode): void {
  for (const element of root.querySelectorAll<HTMLElement>('h1, h2, h3, p, span, div')) {
    const text = (element.textContent ?? '').trim();
    if (text.length > 160 || !START_DIALOG_TEXTS.some(marker => text.startsWith(marker))) continue;
    let node: HTMLElement | null = element;
    for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
      const rect = node.getBoundingClientRect();
      if (rect.width > window.innerWidth * 0.95 || rect.height > window.innerHeight * 0.95) continue;
      if (window.getComputedStyle(node).position === 'fixed' || node.getAttribute('role') === 'dialog') {
        node.style.display = 'none';
        break;
      }
    }
  }
}

function hideEnterprisePlugins(root: ParentNode): void {
  for (const element of root.querySelectorAll<HTMLElement>('span, strong, div, code')) {
    const text = (element.textContent ?? '').trim();
    if (!ENTERPRISE_PLUGINS.some(name => text === name || text.startsWith(name + ' ') || text.startsWith(name + '·'))) continue;
    let row: HTMLElement | null = element;
    for (let depth = 0; row && depth < 8; depth += 1, row = row.parentElement) {
      if (row.clientHeight > 200) break;
      if (row.querySelector('[role="switch"], button, input[type="checkbox"]')) {
        row.style.display = 'none';
        break;
      }
    }
  }
}

export function installShellCleanup(): () => void {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  const apply = () => { hideByLabel(document); hideStartDialog(document); hideEnterprisePlugins(document); rebrand(document) }
  apply()
  const observer = new MutationObserver(apply)
  observer.observe(document.body, { childList: true, subtree: true })
  return () => { observer.disconnect(); style.remove() }
}
