// Kjøres inne på StudentWeb-siden via chrome.scripting.executeScript({ files: ['scraper.js'] }).
// Leser bare rå rader; sammenslåing og utregning skjer i calc.js.
// Verdien av siste uttrykk i filen er resultatet popupen får tilbake.
//
// Strukturen på resultatsiden (FS StudentWeb):
//   - ett emne kan ha flere rader: første rad har klassen "resultatTop" (eller "none" hvis den står alene),
//     de neste har klassen "resultat"
//   - emnecellen (td.col2Emne) har koden i .uuHidden og navnet i siste div.infoLinje;
//     på "resultat"-radene er infoLinje tom, så koden må hentes fra .uuHidden
//   - delvurderinger ("Del: Arbeidskrav") er merket med .vurderingsdelInfo
//   - tabellen "Deler der samlet resultat ikke er beregnet" har bare delvurderinger
(() => {
    // synlig tekst, eller råtekst hvis elementet er skjult (innerText er tom for skjulte barn)
    const text = el => (el?.innerText?.trim() || el?.textContent?.trim() || '').replace(/[ \t]+/g, ' ');
    const lines = el => text(el).split('\n').map(s => s.trim()).filter(Boolean);
    const lastLine = el => lines(el).pop() ?? '';

    // knapper som "Ta emnet på nytt" ligger i samme celle som emnenavnet
    const BUTTON_TEXT = /^(ta emnet på nytt|retake)/i;
    const COURSE_CODE = /^[A-ZÆØÅ0-9][A-ZÆØÅ0-9._-]*\d[A-ZÆØÅ0-9._-]*$/;
    // skjulte kolonnetitler i cellen skal aldri leses som navn eller karakter
    const COURSE_TITLE = /^(emne|course)$/i;
    const RESULT_TITLE = /^(resultat|result|karakter|grade)$/i;
    const grade = s => (RESULT_TITLE.test(s) ? '' : s);

    // navnet er siste linje (som før, også for eksterne resultater)
    function readCourse(cell, { internal }) {
        if (!cell) return { code: '', name: '' };
        const hiddenCode = text(cell.querySelector('.uuHidden'));
        const infoLines = [...cell.querySelectorAll('div.infoLinje')]
            .filter(d => !d.querySelector('button, input'))
            .map(text)
            .filter(Boolean);
        const all = (infoLines.length ? infoLines : lines(cell))
            .filter(l => !BUTTON_TEXT.test(l) && !COURSE_TITLE.test(l));
        // interne celler har koden først, også koder uten tall (f.eks. EXPHIL-HFEKS)
        const code = hiddenCode || all.find(l => COURSE_CODE.test(l)) || (internal && all.length > 1 ? all[0] : '');
        const last = all.at(-1) ?? '';
        return { code, name: last === code ? '' : last };
    }

    // "Del: Arbeidskrav" eller bare "Arbeidskrav" er delvurderinger, ikke emneresultat (bare radens egne celler)
    const PART = /^(del|part)\s*:/i;
    const COURSEWORK = /^(arbeidskrav|coursework requirements?|compulsory (coursework|assignments?))$/i;
    const PARTS_TABLE = /ikke er beregnet|not (yet )?(been )?calculated/i;
    const tableTitle = t => [t?.caption, t?.tHead].map(text).join(' ') + ' ' + (t?.getAttribute('aria-label') ?? '');
    const isPartRow = tr =>
        PARTS_TABLE.test(tableTitle(tr.closest('table'))) ||
        tr.querySelector(':scope > td .vurderingsdelInfo') != null ||
        [...tr.querySelectorAll(':scope > td')].some(td => lines(td).some(l => PART.test(l) || COURSEWORK.test(l)));

    const rows = [];

    // interne resultater — alle rader med en resultatcelle, også rad nr. 2+ i et emne
    const internalRows = new Set([...document.querySelectorAll('td.col6Resultat')].map(td => td.closest('tr')));
    internalRows.forEach((tr) => {
        if (!tr) return;
        const resultCell = tr.querySelector(':scope > td.col6Resultat');
        const creditsCell = tr.querySelector(':scope > td.col7Studiepoeng');
        rows.push({
            ...readCourse(tr.querySelector(':scope > td.col2Emne'), { internal: true }),
            grade: grade(text(resultCell?.querySelector('div.infoLinje span')) || lastLine(resultCell)),
            credits: text(creditsCell?.querySelector('span')) || lastLine(creditsCell),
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
