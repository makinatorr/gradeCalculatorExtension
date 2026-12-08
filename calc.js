// Rene funksjoner for utregning. Ingen DOM, ingen chrome.* — testes med node --test.

import { LETTERS, LETTER_VALUE, gradeCategory, gradeRank, letterFromAverage, normalizeGrade } from './grades.js';

// "7,5" → 7.5, tomt/ugyldig → null
export function parseCredits(text) {
    if (typeof text === 'number') return Number.isFinite(text) ? text : null;
    const n = parseFloat(String(text ?? '').replace(',', '.'));
    return Number.isFinite(n) ? n : null;
}

// slår sammen rå rader fra StudentWeb til ett emne per emnekode (eller navn når koden mangler)
// eksterne emner holdes adskilt fra egne emner: to institusjoner kan bruke samme kode for ulike emner
// rader for delvurderinger (f.eks. "Del: Arbeidskrav") er ikke emneresultater og hoppes over
// ved flere forsøk beholdes beste resultat; ved likt resultat beholdes det første
export function mergeAttempts(rows) {
    const names = new Map();
    const best = new Map();

    for (const row of rows) {
        const code = row.code?.trim() || '';
        const name = row.name?.trim() || '';
        const id = code || name;
        if (!id) continue;
        const key = row.source === 'external' ? `ekstern:${id}` : id;

        // navnet står ofte bare på én av radene til et emne
        if (name && !names.has(key)) names.set(key, name);

        const grade = normalizeGrade(row.grade);
        if (row.isPart || !grade) continue;

        const current = best.get(key);
        if (!current || gradeRank(grade) > gradeRank(current.grade)) {
            best.set(key, { key, code, grade, credits: parseCredits(row.credits), external: row.source === 'external' });
        }
    }

    return [...best.values()].map(c => ({ ...c, name: names.get(c.key) || c.code }));
}

export const currentGrade = (course, edits) => edits.get(course.key) ?? course.grade;

// StudentWeb viser ikke studiepoeng for emner som ikke er bestått; brukeren kan legge dem inn i Rediger
export const currentCredits = (course, creditEdits) => creditEdits.get(course.key) ?? course.credits;

// alt popupen trenger for å vise snitt, studiepoeng og fordeling
export function summarize(courses, { excluded = new Set(), edits = new Map(), creditEdits = new Map() } = {}) {
    let weightedSum = 0;
    let gradedCredits = 0;
    let earnedCredits = 0;
    const distribution = Object.fromEntries(LETTERS.map(l => [l, 0]));
    const active = courses.filter(c => !excluded.has(c.key));

    for (const course of active) {
        const grade = currentGrade(course, edits);
        const category = gradeCategory(grade);
        const credits = currentCredits(course, creditEdits) ?? 0;

        if (grade in distribution) distribution[grade]++;
        if (category === 'graded' || category === 'passed') earnedCredits += credits;
        if (category === 'graded' && credits > 0) {
            weightedSum += LETTER_VALUE[grade] * credits;
            gradedCredits += credits;
        }
    }

    const average = gradedCredits > 0 ? weightedSum / gradedCredits : null;
    return {
        average,
        letter: average == null ? null : letterFromAverage(average),
        earnedCredits,
        activeCount: active.length,
        totalCount: courses.length,
        distribution,
        hypothetical: edits.size > 0 || excluded.size > 0 || creditEdits.size > 0,
    };
}
