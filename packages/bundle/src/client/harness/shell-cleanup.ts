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
const BRAND_REPLACEMENTS: Array<[string, string]> = [['探索未至之境', 'SFWork'], ['预览版', '']];

const css = `
.sh-plaza-wrap{display:none!important}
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

export function installShellCleanup(): () => void {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  const apply = () => { hideByLabel(document); rebrand(document) }
  apply()
  const observer = new MutationObserver(apply)
  observer.observe(document.body, { childList: true, subtree: true })
  return () => { observer.disconnect(); style.remove() }
}
