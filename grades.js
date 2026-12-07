// Én kilde for karakterskala og hvordan hver resultattekst skal telles.
// Farger ligger kun i style.css (--grade-A … --grade-F).

export const LETTER_VALUE = { A: 5, B: 4, C: 3, D: 2, E: 1 };
export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

// valgene i Rediger-fanen
export const EDIT_OPTIONS = ['A', 'B', 'C', 'D', 'E', 'F', 'Bestått', 'Ikke bestått'];

// resultater som gir studiepoeng, men ikke teller i snittet
const PASSED = new Set([
    'bestått', 'godkjent',
    'passed', 'pass', 'approved',
]);

// resultater som ikke gir studiepoeng
const FAILED = new Set([
    'f', 'ikke bestått', 'ikke godkjent', 'ikke møtt', 'legeattest',
    'trekk', 'trukket', 'avbrutt', 'underkjent', 'annullert',
    'failed', 'fail', 'not passed', 'not approved', 'did not attend',
    'absent', 'medical certificate', 'withdrawn', 'cancelled',
]);

// "Ikke\nmøtt" → "Ikke møtt"
export const normalizeGrade = (text) => (text ?? '').replace(/\s+/g, ' ').trim();

// 'graded' (A–E): teller i snitt og gir studiepoeng
// 'passed': gir studiepoeng, teller ikke i snitt
// 'failed' / 'unknown': gir ingenting
export function gradeCategory(grade) {
    const g = normalizeGrade(grade);
    if (g in LETTER_VALUE) return 'graded';
    const key = g.toLowerCase();
    if (PASSED.has(key)) return 'passed';
    if (FAILED.has(key)) return 'failed';
    return 'unknown';
}

// brukes for å velge beste forsøk når et emne er tatt flere ganger
export function gradeRank(grade) {
    const g = normalizeGrade(grade);
    switch (gradeCategory(g)) {
        case 'graded': return LETTER_VALUE[g];
        case 'passed': return 0.5;
        default: return 0;
    }
}

// konverterer tallsnitt til bokstavkarakter
export function letterFromAverage(n) {
    if (n >= 4.5) return 'A';
    if (n >= 3.5) return 'B';
    if (n >= 2.5) return 'C';
    if (n >= 1.5) return 'D';
    if (n >= 0.5) return 'E';
    return 'F';
}
