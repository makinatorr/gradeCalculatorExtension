// Kjøres inne på StudentWeb-siden via chrome.scripting.executeScript({ files: ['scraper.js'] }).
// Leser bare rå rader; sammenslåing og utregning skjer i calc.js.
// Verdien av siste uttrykk i filen er resultatet popupen får tilbake.
(() => {
    // synlig tekst, eller råtekst hvis elementet er skjult (innerText er tom for skjulte barn)
    const text = el => (el?.innerText?.trim() || el?.textContent?.trim() || '').replace(/[ \t]+/g, ' ');
    const lines = el => text(el).split('\n').map(s => s.trim()).filter(Boolean);
    const lastLine = el => lines(el).pop() ?? '';

    // knapper som "Ta emnet på nytt" ligger i samme celle som emnenavnet
    const BUTTON_TEXT = /^(ta emnet på nytt|retake)/i;
    const COURSE_CODE = /^[A-ZÆØÅ0-9][A-ZÆØÅ0-9._-]*\d[A-ZÆØÅ0-9._-]*$/;
    const PART = /^(del|part)\s*:/i;
    // skjulte kolonnetitler i cellen skal aldri leses som en karakter
    const HEADER = /^(resultat|result|karakter|grade)$/i;
    const grade = s => (HEADER.test(s) ? '' : s);

    // navnet er siste linje (som før, også for eksterne resultater);
    // koden brukes bare når en linje faktisk ser ut som en emnekode
    // (navnet mangler ofte på rad nr. 2+ for samme emne)
    function readCourse(cell, { internal }) {
        if (!cell) return { code: '', name: '' };
        const infoLines = [...cell.querySelectorAll('div.infoLinje')]
            .filter(d => !d.querySelector('button, input'))
            .map(text);
        const all = (infoLines.length ? infoLines : lines(cell)).filter(l => l && !BUTTON_TEXT.test(l));
        // interne celler har alltid koden først, også koder uten tall (f.eks. EXPHIL-HFEKS)
        const code = all.find(l => COURSE_CODE.test(l)) ?? (internal && all.length > 1 ? all[0] : '');
        const last = all.at(-1) ?? '';
        return { code, name: last === code ? '' : last };
    }

    // "Del: Arbeidskrav" eller bare "Arbeidskrav" er delvurderinger, ikke emneresultat (bare radens egne celler)
    const COURSEWORK = /^(arbeidskrav|coursework requirements?|compulsory (coursework|assignments?))$/i;
    // egen tabell: "Deler der samlet resultat ikke er beregnet"
    const PARTS_TABLE = /ikke er beregnet|not (yet )?(been )?calculated/i;
    const tableTitle = t => [t?.caption, t?.tHead].map(text).join(' ') + ' ' + (t?.getAttribute('aria-label') ?? '');
    const isPartRow = tr =>
        PARTS_TABLE.test(tableTitle(tr.closest('table'))) ||
        [...tr.querySelectorAll(':scope > td')].some(td => lines(td).some(l => PART.test(l) || COURSEWORK.test(l)));

    const rows = [];

    // interne resultater — fungerer for alle FS-institusjoner
    document.querySelectorAll('tr.resultatTop, tr.none').forEach((tr) => {
        const resultCell = tr.querySelector('td.col6Resultat');
        rows.push({
            ...readCourse(tr.querySelector('td.col2Emne'), { internal: true }),
            grade: grade(text(resultCell?.querySelector('div.infoLinje span')) || lastLine(resultCell)),
            credits: text(tr.querySelector('td.col7Studiepoeng span')) || lastLine(tr.querySelector('td.col7Studiepoeng')),
            isPart: isPartRow(tr),
            source: 'internal',
        });
    });

    // eksterne resultater fra andre universiteter
    document.querySelectorAll('td.col2EksternEmne').forEach((cell) => {
        const tr = cell.closest('tr');
        if (!tr) return;
        rows.push({
            ...readCourse(cell, { internal: false }),
            grade: grade(lastLine(tr.querySelector('td.col3EksternResultat'))),
            credits: lastLine(tr.querySelector('td.col4EksternStudiepoeng')),
            isPart: isPartRow(tr),
            source: 'external',
        });
    });

    return { rows };
})();
