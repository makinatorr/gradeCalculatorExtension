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

    // emnekode står først, emnenavn etter (navnet mangler ofte på rad nr. 2+ for samme emne)
    function readCourse(cell) {
        if (!cell) return { code: '', name: '' };
        const infoLines = [...cell.querySelectorAll('div.infoLinje')]
            .filter(d => !d.querySelector('button, input'))
            .map(text);
        const all = (infoLines.length ? infoLines : lines(cell)).filter(l => l && !BUTTON_TEXT.test(l));
        // med to linjer eller flere er første alltid koden (også koder uten tall, f.eks. EXPHIL-HFEKS);
        // med én linje avgjør formen om det er en kode eller et navn
        const code = all.length > 1 || COURSE_CODE.test(all[0] ?? '') ? all[0] ?? '' : '';
        const name = all.find(l => l !== code) ?? '';
        return { code, name };
    }

    // "Del: Arbeidskrav" o.l. er delvurderinger, ikke emneresultat (bare radens egne celler)
    const isPartRow = tr => [...tr.querySelectorAll(':scope > td')].some(td => lines(td).some(l => PART.test(l)));

    const rows = [];

    // interne resultater — fungerer for alle FS-institusjoner
    document.querySelectorAll('tr.resultatTop, tr.none').forEach((tr) => {
        const resultCell = tr.querySelector('td.col6Resultat');
        rows.push({
            ...readCourse(tr.querySelector('td.col2Emne')),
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
            ...readCourse(cell),
            grade: grade(lastLine(tr.querySelector('td.col3EksternResultat'))),
            credits: lastLine(tr.querySelector('td.col4EksternStudiepoeng')),
            isPart: isPartRow(tr),
            source: 'external',
        });
    });

    return { rows };
})();
