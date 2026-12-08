import { test } from 'node:test';
import assert from 'node:assert/strict';

import { gradeCategory, gradeRank, letterFromAverage, normalizeGrade } from '../grades.js';
import { mergeAttempts, parseCredits, summarize, currentGrade, currentCredits } from '../calc.js';

// oppbygd etter strukturen på en ekte resultatside, med oppdiktede emner
const row = (code, name, grade, credits = '', isPart = false, source = 'internal') => ({ code, name, grade, credits, isPart, source });
const ext = (code, name, grade, credits = '') => row(code, name, grade, credits, false, 'external');

test('grade categories, Norwegian and English', () => {
    for (const g of ['A', 'B', 'C', 'D', 'E']) assert.equal(gradeCategory(g), 'graded');
    for (const g of ['Bestått', 'Godkjent', 'Passed', 'pass']) assert.equal(gradeCategory(g), 'passed');
    for (const g of ['F', 'Ikke bestått', 'Ikke godkjent', 'Ikke møtt', 'Legeattest', 'Trekk', 'Failed', 'Fail'])
        assert.equal(gradeCategory(g), 'failed', g);
    assert.equal(gradeCategory('Noe helt annet'), 'unknown');
});

test('grade text with line breaks is normalised', () => {
    assert.equal(normalizeGrade('Ikke\n  møtt '), 'Ikke møtt');
    assert.equal(gradeCategory('Ikke\nmøtt'), 'failed');
});

test('retake ranking: letter > passed > failed/unknown', () => {
    assert.ok(gradeRank('E') > gradeRank('Bestått'));
    assert.ok(gradeRank('Bestått') > gradeRank('Ikke bestått'));
    assert.equal(gradeRank('Ikke møtt'), gradeRank('F'));
});

test('parseCredits handles comma, blanks and garbage', () => {
    assert.equal(parseCredits('7,5'), 7.5);
    assert.equal(parseCredits('10'), 10);
    assert.equal(parseCredits(''), null);
    assert.equal(parseCredits(undefined), null);
    assert.equal(parseCredits('—'), null);
    assert.equal(parseCredits(NaN), null);
});

test('a course split over several rows becomes one course with its name', () => {
    const courses = mergeAttempts([
        row('TEST1000', 'Diskret testing', 'Godkjent', '', true), // Del: Arbeidskrav
        row('TEST1000', '', 'C', '10'),
    ]);
    assert.deepEqual(courses, [{ key: 'TEST1000', code: 'TEST1000', name: 'Diskret testing', grade: 'C', credits: 10, external: false }]);
});

test('failed then passed keeps the pass, in either order', () => {
    const failedFirst = mergeAttempts([row('T1', 'X', 'Ikke bestått'), row('T1', 'X', 'Bestått', '10')]);
    const passedFirst = mergeAttempts([row('T1', 'X', 'Bestått', '10'), row('T1', 'X', 'Ikke bestått')]);
    assert.equal(failedFirst[0].grade, 'Bestått');
    assert.equal(passedFirst[0].grade, 'Bestått');
    assert.equal(failedFirst[0].credits, 10);
});

test('failed attempts then a letter keeps the letter', () => {
    const [c] = mergeAttempts([
        row('T2', 'Testlagring', 'Legeattest'),
        row('T2', 'Testlagring', 'Ikke møtt'),
        row('T2', 'Testlagring', 'Godkjent', '', true),
        row('T2', 'Testlagring', 'C', '7,5'),
    ]);
    assert.equal(c.grade, 'C');
});

test('better improvement exam replaces the old grade, worse does not', () => {
    assert.equal(mergeAttempts([row('T3', 'X', 'C', '10'), row('T3', 'X', 'B', '10')])[0].grade, 'B');
    assert.equal(mergeAttempts([row('T3', 'X', 'B', '10'), row('T3', 'X', 'C', '10')])[0].grade, 'B');
});

test('same name, different codes stay separate', () => {
    const courses = mergeAttempts([row('BACH3000', 'Bacheloroppgave', 'A', '20'), row('BACH3001', 'Bacheloroppgave', 'C', '20')]);
    assert.equal(courses.length, 2);
});

test('rows without a code fall back to the name', () => {
    const courses = mergeAttempts([row('', 'Ekstern emne', 'B', '7,5')]);
    assert.equal(courses[0].key, 'Ekstern emne');
    assert.equal(courses[0].credits, 7.5);
});

test('courses with only part results are left out', () => {
    assert.deepEqual(mergeAttempts([row('T4', 'X', 'Godkjent', '', true)]), []);
});

test('weighted average, earned credits and distribution', () => {
    const courses = mergeAttempts([
        row('A1', 'a', 'A', '10'),
        row('C1', 'c', 'C', '10'),
        row('P1', 'p', 'Bestått', '10'),
        row('F1', 'f', 'Ikke bestått'),
        row('N1', 'n', 'Ikke møtt', '10'), // failed results never give credits
        row('X1', 'x', 'B', ''),            // missing credits: not in average
    ]);
    const s = summarize(courses);
    assert.equal(s.average, 4);
    assert.equal(s.letter, 'B');
    assert.equal(s.earnedCredits, 30);
    assert.equal(s.activeCount, 6);
    assert.equal(s.totalCount, 6);
    assert.deepEqual(s.distribution, { A: 1, B: 1, C: 1, D: 0, E: 0, F: 0 });
    assert.equal(s.hypothetical, false);
});

test('edits and exclusions change the result and mark it hypothetical', () => {
    const courses = mergeAttempts([row('A1', 'a', 'A', '10'), row('C1', 'c', 'C', '10')]);
    const edited = summarize(courses, { edits: new Map([['C1', 'A']]) });
    assert.equal(edited.average, 5);
    assert.equal(edited.hypothetical, true);
    assert.equal(currentGrade(courses[1], new Map([['C1', 'A']])), 'A');

    const excluded = summarize(courses, { excluded: new Set(['A1']) });
    assert.equal(excluded.average, 3);
    assert.equal(excluded.activeCount, 1);
    assert.equal(excluded.hypothetical, true);
});

test('no graded courses gives no average', () => {
    const s = summarize(mergeAttempts([row('P1', 'p', 'Bestått', '10')]));
    assert.equal(s.average, null);
    assert.equal(s.letter, null);
    assert.equal(s.earnedCredits, 10);
});

test('letter boundaries', () => {
    assert.equal(letterFromAverage(4.5), 'A');
    assert.equal(letterFromAverage(4.49), 'B');
    assert.equal(letterFromAverage(3.5), 'B');
    assert.equal(letterFromAverage(2.5), 'C');
    assert.equal(letterFromAverage(1.5), 'D');
    assert.equal(letterFromAverage(1.0), 'E');
});

test('several universities: external results count in the same average', () => {
    const courses = mergeAttempts([
        row('OWN1000', 'Eget emne', 'A', '10'),
        ext('', 'Emne fra annet universitet', 'C', '7,5'),
        ext('INF100', 'Programmering ved UiB', 'B', '10'),
    ]);
    assert.equal(courses.length, 3);
    const s = summarize(courses);
    assert.equal(s.earnedCredits, 27.5);
    assert.equal(s.average.toFixed(2), ((5 * 10 + 3 * 7.5 + 4 * 10) / 27.5).toFixed(2));
});

test('several universities: same code at another institution stays separate', () => {
    const courses = mergeAttempts([row('MAT1001', 'Matte her', 'B', '10'), ext('MAT1001', 'Matte der', 'D', '10')]);
    assert.equal(courses.length, 2);
    assert.deepEqual(courses.map(c => c.grade).sort(), ['B', 'D']);
});

test('several universities: external retakes without a code merge by name, best kept', () => {
    const courses = mergeAttempts([ext('', 'Statistikk', 'E', '10'), ext('', 'Statistikk', 'C', '10')]);
    assert.equal(courses.length, 1);
    assert.equal(courses[0].grade, 'C');
    assert.equal(courses[0].external, true);
});

test('several studies at the same institution: same code merges', () => {
    const courses = mergeAttempts([row('EXPHIL03', 'Examen philosophicum', 'C', '10'), row('EXPHIL03', '', 'B', '10')]);
    assert.equal(courses.length, 1);
    assert.equal(courses[0].grade, 'B');
    assert.equal(courses[0].name, 'Examen philosophicum');
});

test('coursework approval never beats the real exam result', () => {
    // fravær på eksamen, men Godkjent arbeidskrav i deltabellen
    const [c] = mergeAttempts([
        row('T5', 'Testlagring', 'Ikke møtt'),
        row('T5', 'Testlagring', 'Trekk'),
        row('T5', 'Testlagring', 'Godkjent', '', true),
    ]);
    assert.equal(c.grade, 'Ikke møtt');
});

test('real StudentWeb layout: groups with sub-rows, old attempts and the parts table', () => {
    // samme mønster som en ekte resultatside, med oppdiktede emner
    const part = (code, name, grade) => row(code, name, grade, '', true);
    const courses = mergeAttempts([
        part('EMNE1300', 'Diskret testing', 'Godkjent'),        // resultatTop: Del: Arbeidskrav
        row('EMNE1300', '', 'C', '10'),                           // resultat: bare kode, karakteren står her
        row('EMNE1500', 'Testbaser', 'Ikke møtt'),
        row('EMNE1500', 'Testbaser', 'Legeattest'),
        part('EMNE1500', 'Testbaser', 'Godkjent'),
        row('EMNE1500', '', 'D', '10'),
        row('EMNE2200', 'Systemtesting', 'A', '10'),
        part('EMNE2200', '', 'Godkjent'),
        row('EMNE2200', 'Systemtesting', 'Ikke bestått'),        // eldre forsøk
        row('EMNE3625', 'Testintelligens', 'Ikke bestått'),
        part('EMNE3710', 'Testprosjekt', 'Ikke godkjent'),       // deltabellen: emnet har ikke resultat ennå
        part('EMNE3625', 'Testintelligens', 'Godkjent'),
    ]);
    const byCode = Object.fromEntries(courses.map(c => [c.code, c]));
    assert.deepEqual(Object.keys(byCode), ['EMNE1300', 'EMNE1500', 'EMNE2200', 'EMNE3625']);
    assert.equal(byCode.EMNE1300.grade, 'C');
    assert.equal(byCode.EMNE1300.name, 'Diskret testing');
    assert.equal(byCode.EMNE1500.grade, 'D');
    assert.equal(byCode.EMNE1500.credits, 10);
    assert.equal(byCode.EMNE2200.grade, 'A');
    assert.equal(byCode.EMNE3625.grade, 'Ikke bestått');
    assert.equal(summarize(courses).average, (3 * 10 + 2 * 10 + 5 * 10) / 30);
});

test('credits typed in Rediger make a what-if grade count for a course without credits', () => {
    const courses = mergeAttempts([row('A1', 'a', 'A', '10'), row('F1', 'Ikke bestått ennå', 'Ikke bestått')]);
    const gradeOnly = summarize(courses, { edits: new Map([['F1', 'B']]) });
    assert.equal(gradeOnly.average, 5); // uten studiepoeng teller B ingenting

    const withCredits = summarize(courses, { edits: new Map([['F1', 'B']]), creditEdits: new Map([['F1', 10]]) });
    assert.equal(withCredits.average, 4.5);
    assert.equal(withCredits.earnedCredits, 20);
    assert.equal(withCredits.hypothetical, true);
    assert.equal(currentCredits(courses[1], new Map([['F1', 10]])), 10);
    assert.equal(currentCredits(courses[1], new Map()), null);
});
