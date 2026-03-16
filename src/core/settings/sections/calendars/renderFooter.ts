export function renderFooter(containerEl: HTMLElement): void {
  const footerEl = containerEl.createDiv({ cls: 'settings-footer' });

  footerEl.createEl('p', {
    text: 'Obsidian Fellow Extension',
    cls: 'settings-footer-text'
  });

  const linksContainer = footerEl.createDiv({ cls: 'settings-footer-links' });

  linksContainer.createEl('a', {
    text: 'GitHub Repository',
    attr: { href: 'https://github.com/fkeijzer/obsidian-fellow-extension' },
    cls: 'settings-footer-link'
  });
  
  linksContainer.createEl('a', {
    text: 'Report an issue',
    attr: {
      href: 'https://github.com/fkeijzer/obsidian-fellow-extension/issues'
    },
    cls: 'settings-footer-link'
  });
}