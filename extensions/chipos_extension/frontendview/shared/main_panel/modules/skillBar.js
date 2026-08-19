/**
 * Skill Bar — collapsible inline skill tree between execution strip and input.
 * Renders skill categories/items inside the webview, replaces native TreeView.
 */

let _deps;
let _data = null;
let _enabled = true;
let _expanded = false;
let _settingsLoaded = false;

const EL = {};

export function init(deps) {
  _deps = deps;

  EL.bar = document.getElementById('skillBar');
  EL.composer = document.getElementById('soloComposer');
  EL.header = document.getElementById('skillBarHeader');
  EL.toggle = document.getElementById('skillBarToggle');
  EL.switchInput = document.getElementById('skillBarSwitch');
  EL.count = document.getElementById('skillBarCount');
  EL.body = document.getElementById('skillBarBody');
  EL.tree = document.getElementById('skillBarTree');

  if (!EL.bar) return;

  EL.header.addEventListener('click', (e) => {
    if (e.target.closest('.skill-bar-switch-wrap')) return;
    _toggleExpand();
  });

  EL.switchInput.addEventListener('change', () => {
    if (!_settingsLoaded) return;
    _enabled = EL.switchInput.checked;
    _deps.host.send('settingChange', { key: 'dynamicSkill.enabled', value: _enabled });
    _updateUI();
  });

  _deps.bus.on('skillTreeData', (msg) => {
    _data = msg.data || null;
    _updateUI();
  });

  _deps.bus.on('initSettings', (msg) => {
    if (msg.data && typeof msg.data.dynamicSkillEnabled === 'boolean') {
      _enabled = msg.data.dynamicSkillEnabled;
      _settingsLoaded = true;
    }
    _updateUI();
  });

  _updateUI();
}

function _toggleExpand() {
  if (!_data || _data.total_skills === 0) return;
  _expanded = !_expanded;
  _updateUI();
}

function _updateUI() {
  if (!EL.bar) return;

  EL.bar.classList.remove('hidden');
  EL.composer?.classList.toggle('skill-bar-visible', !EL.bar.classList.contains('hidden'));
  EL.switchInput.checked = _enabled;
  EL.switchInput.disabled = !_settingsLoaded;
  EL.switchInput.setAttribute('aria-busy', String(!_settingsLoaded));

  const total = _data ? _data.total_skills : 0;
  EL.count.textContent = total > 0 ? `(${total} 条)` : '(暂无)';

  if (total === 0) {
    EL.bar.classList.add('skill-bar-empty');
    _expanded = false;
  } else {
    EL.bar.classList.remove('skill-bar-empty');
  }

  if (_expanded && total > 0) {
    EL.bar.classList.add('skill-bar-expanded');
    EL.bar.classList.remove('skill-bar-collapsed');
    EL.toggle.innerHTML = _caretUp();
    _renderTree();
  } else {
    EL.bar.classList.remove('skill-bar-expanded');
    EL.bar.classList.add('skill-bar-collapsed');
    EL.toggle.innerHTML = _caretDown();
    EL.body.style.display = 'none';
  }
}

function _renderTree() {
  if (!_data || !EL.tree) return;
  EL.body.style.display = 'block';
  EL.tree.innerHTML = '';

  for (const cat of _data.children) {
    _renderCategory(EL.tree, cat, 0);
  }
}

function _renderCategory(parent, cat, depth) {
  const count = cat.skill_count ?? (cat.skills?.length ?? 0);
  const catEl = document.createElement('div');
  catEl.className = 'skill-tree-category';
  catEl.style.paddingLeft = `${depth * 14}px`;

  const header = document.createElement('div');
  header.className = 'skill-tree-cat-header';
  header.innerHTML = `<span class="skill-tree-cat-icon">📁</span><span class="skill-tree-cat-label">${_esc(cat.label)}</span><span class="skill-tree-cat-count">(${count})</span>`;
  catEl.appendChild(header);

  const body = document.createElement('div');
  body.className = 'skill-tree-cat-body';

  let catExpanded = true;
  header.addEventListener('click', () => {
    catExpanded = !catExpanded;
    body.style.display = catExpanded ? 'block' : 'none';
    header.querySelector('.skill-tree-cat-icon').textContent = catExpanded ? '📁' : '📂';
  });

  if (cat.children) {
    for (const child of cat.children) {
      _renderCategory(body, child, depth + 1);
    }
  }

  if (cat.skills) {
    for (const skill of cat.skills) {
      _renderSkill(body, skill, depth + 1);
    }
  }

  catEl.appendChild(body);
  parent.appendChild(catEl);
}

function _renderSkill(parent, skill, depth) {
  const el = document.createElement('div');
  el.className = 'skill-tree-item';
  el.style.paddingLeft = `${depth * 14}px`;

  const icon = skill.status === 'validated' ? '✅' : '○';
  el.innerHTML = `<span class="skill-tree-item-icon">${icon}</span><span class="skill-tree-item-text">${_esc(skill.description)}</span>`;
  el.title = `${skill.skill_id}\n状态: ${skill.status} | 置信度: ${skill.confidence}\n加载: ${skill.stats.loaded_count} 次, 成功: ${skill.stats.success_after_load} 次`;

  parent.appendChild(el);
}

function _esc(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

function _caretDown() {
  return '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M3.7 5.7L8 10 12.3 5.7 13.7 7.1 8 12.8 2.3 7.1z"/></svg>';
}

function _caretUp() {
  return '<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M12.3 10.3L8 6 3.7 10.3 2.3 8.9 8 3.2 13.7 8.9z"/></svg>';
}
