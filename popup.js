import { EDIT_OPTIONS, LETTERS } from './grades.js';
import { currentCredits, currentGrade, mergeAttempts, summarize } from './calc.js';

// endringer gjelder bare så lenge popupen er åpen
let courses = [];
const excluded = new Set();
const edits = new Map();
const creditEdits = new Map(); // studiepoeng lagt inn for emner der StudentWeb ikke viser dem

const $ = (id) => document.getElementById(id);

// lager DOM-elementer uten innerHTML, så emnenavn alltid vises som ren tekst
function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
        if (key === 'class') node.className = value;
        else if (key in node) node[key] = value;
        else node.setAttribute(key, value);
    }
    node.append(...children.filter(c => c != null));
    return node;
}

const gradeClass = (grade) => (LETTERS.includes(grade) ? `grade-${grade}` : 'grade-other');
const formatCredits = (n) => n.toLocaleString('nb-NO');
const courseTitle = (c) => (c.code && c.code !== c.name ? `${c.code} · ${c.name}` : c.name);

function showError(title, text) {
    $('innhold').hidden = true;
    $('feil-tittel').textContent = title;
    $('feil-tekst').textContent = text;
    $('feil').hidden = false;
}

// snitt, bokstav og studiepoeng øverst — kalles hver gang noe endres
function renderSummary() {
    const s = summarize(courses, { excluded, edits, creditEdits });

    $('avg-num').textContent = s.average != null ? s.average.toFixed(2) : '—';
    $('avg-letter').textContent = s.letter ?? '';
    $('avg-letter').className = 'score-letter' + (s.letter ? ` grade-${s.letter}` : '');
    $('hypotetisk').hidden = !s.hypothetical;
    $('avg-meta').textContent =
        `${formatCredits(s.earnedCredits)} studiepoeng · ${s.activeCount} av ${s.totalCount} emner`;

    return s;
}

function renderOverview() {
    const { distribution, activeCount } = renderSummary();

    $('grade-bar').replaceChildren(...LETTERS.filter(g => distribution[g] > 0).map(g =>
        el('div', { class: `bar-seg bg-${g}`, style: `flex: ${distribution[g] / activeCount}` })
    ));
    $('bar-legend').replaceChildren(...LETTERS.filter(g => distribution[g] > 0).map(g =>
        el('div', { class: 'legend-item' }, el('div', { class: `legend-dot bg-${g}` }), `${g}: ${distribution[g]}`)
    ));

    $('tabell').replaceChildren(...courses.map((c) => {
        const grade = currentGrade(c, edits);
        const credits = currentCredits(c, creditEdits);
        const edited = edits.has(c.key);
        return el('div', { class: 'table-row' + (excluded.has(c.key) ? ' utelatt' : '') + (edited ? ' endret' : '') },
            el('span', { class: 'row-emne', title: courseTitle(c) }, c.name),
            el('span', { class: `row-karakter ${gradeClass(grade)}`, title: edited ? `Endret fra ${c.grade}` : '' }, grade),
            el('span', { class: 'row-sp' + (creditEdits.has(c.key) ? ' endret' : '') }, credits != null ? formatCredits(credits) : '—'),
        );
    }));
}

function renderEditor() {
    $('edit-list').replaceChildren(...courses.map((c, i) => {
        const id = `emne-${i}`;
        const grade = currentGrade(c, edits);

        // originalkarakteren skal alltid kunne velges, også når den ikke er i standardlisten
        const options = EDIT_OPTIONS.includes(c.grade) ? EDIT_OPTIONS : [...EDIT_OPTIONS, c.grade];
        const select = el('select', { class: 'edit-karakter' + (edits.has(c.key) ? ' endret' : ''), 'aria-label': `Karakter for ${c.name}` },
            ...options.map(g => el('option', { value: g, selected: g === grade }, g)));

        // StudentWeb viser ikke studiepoeng for emner som ikke er bestått, så de kan legges inn her
        const creditsInput = c.credits == null
            ? el('input', {
                type: 'number', min: '0', step: '0.5', inputMode: 'decimal', placeholder: 'stp',
                class: 'edit-sp' + (creditEdits.has(c.key) ? ' endret' : ''),
                value: creditEdits.get(c.key) ?? '',
                title: 'StudentWeb viser ikke studiepoeng for dette emnet. Legg dem inn for å regne med en tenkt karakter.',
                'aria-label': `Studiepoeng for ${c.name}`,
            })
            : null;

        const checkbox = el('input', { type: 'checkbox', id, checked: !excluded.has(c.key) });
        const row = el('div', { class: 'edit-row' + (excluded.has(c.key) ? ' utelatt' : '') },
            checkbox,
            el('label', { htmlFor: id, class: 'edit-emne', title: courseTitle(c) }, c.name),
            el('div', { class: 'edit-controls' }, select, creditsInput),
        );

        creditsInput?.addEventListener('input', () => {
            const n = parseFloat(creditsInput.value.replace(',', '.'));
            if (Number.isFinite(n) && n > 0) creditEdits.set(c.key, n);
            else creditEdits.delete(c.key);
            creditsInput.classList.toggle('endret', creditEdits.has(c.key));
            renderSummary();
        });

        checkbox.addEventListener('change', () => {
            if (checkbox.checked) excluded.delete(c.key);
            else excluded.add(c.key);
            row.classList.toggle('utelatt', !checkbox.checked);
            renderSummary();
        });

        select.addEventListener('change', () => {
            if (select.value === c.grade) edits.delete(c.key);
            else edits.set(c.key, select.value);
            select.classList.toggle('endret', edits.has(c.key));
            renderSummary();
        });

        return row;
    }));
}

// fane-navigasjon (klikk og piltaster)
const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(tab) {
    for (const t of tabs) {
        const active = t === tab;
        t.setAttribute('aria-selected', String(active));
        t.tabIndex = active ? 0 : -1;
        $(t.getAttribute('aria-controls')).hidden = !active;
    }
    if (tab.id === 'tab-oversikt') renderOverview();
    else renderEditor();
}
tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        next.focus();
        selectTab(next);
    });
});

$('nullstill-btn').addEventListener('click', () => {
    excluded.clear();
    edits.clear();
    creditEdits.clear();
    renderEditor();
    renderSummary();
});

// henter data fra StudentWeb-siden og viser resultatet
async function load() {
    let rows;
    try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const [injection] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['scraper.js'] });
        rows = injection?.result?.rows ?? [];
    } catch {
        showError('Kan ikke lese denne siden', 'Åpne Resultater i StudentWeb og prøv igjen.');
        return;
    }

    courses = mergeAttempts(rows);
    if (courses.length === 0) {
        showError('Ingen resultater funnet', 'Gå til Resultater i StudentWeb og prøv igjen.');
        return;
    }
    renderOverview();
}

load();
