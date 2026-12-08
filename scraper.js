// Kjøres inne på StudentWeb-siden via chrome.scripting.executeScript({ files: ['scraper.js'] }).
// Leser bare rå rader; sammenslåing og utregning skjer i calc.js.
// Verdien av siste uttrykk i filen er resultatet popupen får tilbake.
//
// Strukturen på resultatsiden (FS StudentWeb):
//   - ett emne kan ha flere rader; alle har en td.col6Resultat
//   - emnecellen har koden i .uuHidden (på alle rader) og navnet i siste ikke-tomme div.infoLinje
//   - delvurderinger ("Del: Arbeidskrav") er merket med .vurderingsdelInfo
//   - tabellen "Deler der samlet resultat ikke er beregnet" har bare delvurderinger
(() => {
    const text = el => el?.innerText?.trim() ?? '';
    const lastLine = el => text(el).split('\n').map(s => s.trim()).filter(Boolean).pop() ?? '';

    function readCourse(cell) {
        const code = text(cell?.querySelector('.uuHidden'));
        const names = [...(cell?.querySelectorAll('div.infoLinje') ?? [])].map(text).filter(Boolean);
        const name = names.at(-1) ?? lastLine(cell);
        return { code, name: name === code ? '' : name };
    }

    const PARTS_TABLE = /ikke er beregnet|not (yet )?(been )?calculated/i;
    const isPartRow = tr =>
        tr.querySelector('.vurderingsdelInfo') != null || PARTS_TABLE.test(text(tr.closest('table')?.caption));

    const rows = [];

    // interne resultater, også rad nr. 2+ i et emne
    document.querySelectorAll('td.col6Resultat').forEach((resultCell) => {
        const tr = resultCell.closest('tr');
        rows.push({
            ...readCourse(tr.querySelector('td.col2Emne')),
            grade: text(resultCell.querySelector('div.infoLinje span')),
            credits: text(tr.querySelector('td.col7Studiepoeng span')),
            isPart: isPartRow(tr),
            source: 'internal',
        });
    });

    // eksterne resultater fra andre universiteter
    document.querySelectorAll('td.col2EksternEmne').forEach((cell) => {
        const tr = cell.closest('tr');
        rows.push({
            ...readCourse(cell),
            grade: lastLine(tr.querySelector('td.col3EksternResultat')),
            credits: lastLine(tr.querySelector('td.col4EksternStudiepoeng')),
            isPart: isPartRow(tr),
            source: 'external',
        });
    });

    return { rows };
})();
